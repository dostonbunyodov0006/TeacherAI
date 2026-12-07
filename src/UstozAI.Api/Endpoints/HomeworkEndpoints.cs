using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using UstozAI.Api.Auth;
using UstozAI.Api.Data;
using UstozAI.Api.Services.Learning;

namespace UstozAI.Api.Endpoints;

public record HomeworkListItem(Guid Id, string Title, string Subject, string? Level, DateTimeOffset CreatedAt,
                               string State, int? Score, DateOnly DueDate);
public record HomeworkDetail(Guid Id, string Title, string Subject, string? Level, DateTimeOffset CreatedAt, string State,
                             HomeworkView? Content, HomeworkContent? Solution, HomeworkAnswers? Answers, HomeworkResult? Result);
public record SetSubjectRequest(string Subject, string? Level);
public record GotoLessonRequest(int Lesson);

public static class HomeworkEndpoints
{
    /// <summary>preparing | ready | failed | done</summary>
    private static string State(HomeworkTask h) =>
        h.SubmittedAt is not null ? "done" : h.GenState == 1 ? "ready" : h.GenState == 2 || HomeworkService.Stuck(h) ? "failed" : "preparing";

    public static void MapHomework(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/homework").RequireAuthorization();

        // "Uy ishi" list, newest first (the client groups it into Bugun / Kecha / Oldingi).
        g.MapGet("/", async (HttpContext http, AppDbContext db, CancellationToken ct) =>
        {
            var uid = http.User.UserId();
            var rows = await db.Homework.AsNoTracking().Where(h => h.UserId == uid && h.Topic != null)
                .OrderByDescending(h => h.CreatedAt).Take(60).ToListAsync(ct);
            return rows.Select(h => new HomeworkListItem(h.Id, h.Title, h.Subject, h.Level, h.CreatedAt, State(h), h.Score, h.DueDate));
        });

        // One homework. Before submission the correct answers are NOT included; after it, the full solution + result.
        g.MapGet("/{id:guid}", async (Guid id, HttpContext http, AppDbContext db, CancellationToken ct) =>
        {
            var uid = http.User.UserId();
            var h = await db.Homework.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.UserId == uid, ct);
            if (h is null) return Results.NotFound();
            var content = h.ContentJson is null ? null : JsonSerializer.Deserialize<HomeworkContent>(h.ContentJson, HomeworkService.Json);
            var done = h.SubmittedAt is not null;
            return Results.Ok(new HomeworkDetail(h.Id, h.Title, h.Subject, h.Level, h.CreatedAt, State(h),
                content is null ? null : HomeworkService.PublicView(content),
                done ? content : null,
                done && h.AnswersJson is not null ? JsonSerializer.Deserialize<HomeworkAnswers>(h.AnswersJson, HomeworkService.Json) : null,
                done && h.ResultJson is not null ? JsonSerializer.Deserialize<HomeworkResult>(h.ResultJson, HomeworkService.Json) : null));
        });

        g.MapPost("/{id:guid}/submit", async (Guid id, HomeworkAnswers answers, HttpContext http, HomeworkService svc, CancellationToken ct) =>
            await svc.MissingAsync(http.User.UserId(), id, answers, ct) is { } missing
                ? Results.Problem(missing, statusCode: 400)
                : await svc.SubmitAsync(http.User.UserId(), id, answers, ct) is { } r ? Results.Ok(r) : Results.Conflict("Topshirib bo'lmaydi"))
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(64 * 1024));          // answers are small

        g.MapPost("/{id:guid}/retry", async (Guid id, HttpContext http, HomeworkService svc, CancellationToken ct) =>
            await svc.RetryAsync(http.User.UserId(), id, ct) ? Results.Accepted() : Results.Conflict());

        // Which language to learn and from which level ("0 dan" = A0).
        app.MapPut("/api/mentor/subject", async (SetSubjectRequest req, HttpContext http, AppDbContext db, CancellationToken ct) =>
        {
            var subject = (req.Subject ?? "").Trim().ToLowerInvariant();
            if (!Syllabus.IsSubject(subject)) return Results.BadRequest("subject must be english | russian");
            if (req.Level is not null && !Syllabus.IsLevel(req.Level)) return Results.BadRequest("level must be A0..C2");
            var uid = http.User.UserId();
            var pref = await db.Preferences.FindAsync([uid], ct);
            if (pref is null) { pref = new UserPreference { UserId = uid }; db.Preferences.Add(pref); }
            pref.ActiveSubject = subject;
            var row = await db.Progress.FirstOrDefaultAsync(p => p.UserId == uid && p.Subject == subject, ct);
            if (row is null) { row = new StudentProgress { UserId = uid, Subject = subject }; db.Progress.Add(row); }
            if (req.Level is not null && req.Level != row.Level) { row.Level = req.Level; row.LessonIndex = 0; }   // new level → its first topic
            row.Level ??= "A0";
            row.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { subject, level = row.Level, topic = Syllabus.Topic(subject, row.Level, row.LessonIndex),
                                    lesson = row.LessonIndex + 1, total = Syllabus.TopicsFor(subject, row.Level).Count });
        }).RequireAuthorization();

        // The course map: every topic of the current level, which are done, which is today's.
        app.MapGet("/api/lesson/plan", async (HttpContext http, AppDbContext db, CancellationToken ct) =>
        {
            var uid = http.User.UserId();
            var pref = await db.Preferences.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == uid, ct);
            var subject = Syllabus.IsSubject(pref?.ActiveSubject) ? pref!.ActiveSubject! : null;
            if (subject is null) return Results.Ok(new { subject = (string?)null });
            var row = await db.Progress.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == uid && p.Subject == subject, ct);
            var level = Syllabus.IsLevel(row?.Level) ? row!.Level! : "A0";
            var topics = Syllabus.TopicsFor(subject, level);
            var index = Math.Max(0, row?.LessonIndex ?? 0);
            var review = topics.Count > 0 && index >= topics.Count;      // after the last topic: a review round from the start
            var current = topics.Count == 0 ? 0 : index % topics.Count;
            return Results.Ok(new { subject, level, levelName = Syllabus.LevelName(level), current = current + 1, review, topics });
        }).RequireAuthorization();

        // Jump to a lesson of the current level (repeat an old topic or skip ahead).
        app.MapPut("/api/lesson/goto", async (GotoLessonRequest req, HttpContext http, AppDbContext db, CancellationToken ct) =>
        {
            var uid = http.User.UserId();
            var pref = await db.Preferences.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == uid, ct);
            var subject = Syllabus.IsSubject(pref?.ActiveSubject) ? pref!.ActiveSubject! : null;
            if (subject is null) return Results.BadRequest("choose a subject first");
            var row = await db.Progress.FirstOrDefaultAsync(p => p.UserId == uid && p.Subject == subject, ct);
            if (row is null) return Results.BadRequest("choose a level first");
            var level = Syllabus.IsLevel(row.Level) ? row.Level! : "A0";
            var total = Syllabus.TopicsFor(subject, level).Count;
            if (req.Lesson < 1 || req.Lesson > total) return Results.BadRequest($"lesson must be 1..{total}");
            row.LessonIndex = req.Lesson - 1;
            row.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { subject, level, lesson = req.Lesson, total, topic = Syllabus.Topic(subject, level, row.LessonIndex) });
        }).RequireAuthorization();
    }
}
