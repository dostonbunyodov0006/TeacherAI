using System.Text.Json;
using UstozAI.Api.Data;
using UstozAI.Api.Services.Learning;
using UstozAI.Api.Services.Mentor;
using Xunit;

namespace UstozAI.Tests;

/// <summary>Teacher = an English / Russian teacher: syllabus, lesson plan, homework (no answers leak), teacher-only rule.</summary>
public class LanguageSchoolTests
{
    [Theory]
    [InlineData("english")]
    [InlineData("russian")]
    public void Every_level_has_a_syllabus(string subject)
    {
        foreach (var level in Syllabus.Levels)
            Assert.True(Syllabus.TopicsFor(subject, level).Count >= 7, $"{subject} {level}");
    }

    [Fact]
    public void After_the_last_topic_comes_a_review_round()
    {
        var topics = Syllabus.TopicsFor("english", "A1");
        Assert.Equal(topics[0], Syllabus.Topic("english", "A1", 0));
        Assert.StartsWith("Takrorlash", Syllabus.Topic("english", "A1", topics.Count));
    }

    [Fact]
    public void Russian_starts_with_the_cyrillic_alphabet() =>
        Assert.Contains("Kirill", Syllabus.Topic("russian", "A0", 0));

    [Fact]
    public void Lesson_brief_names_language_level_topic_and_plan()
    {
        var row = new StudentProgress { Subject = "english", Level = "A1", LessonIndex = 2 };
        var brief = LessonPlan.Brief("english", row, null, lessonEnd: false);
        Assert.Contains("ingliz tili", brief);
        Assert.Contains("A1", brief);
        Assert.Contains(Syllabus.Topic("english", "A1", 2), brief);
        Assert.Contains("mini-test", brief);
    }

    [Fact]
    public void No_language_chosen_means_teacher_asks_to_choose_first() =>
        Assert.Contains("TANLAMAGAN", LessonPlan.Brief(null, null, null, false));

    [Fact]
    public void Lesson_end_points_to_the_homework_section() =>
        Assert.Contains("Uy ishi", LessonPlan.Brief("russian", new StudentProgress { Level = "A0" }, null, lessonEnd: true));

    [Fact]
    public void Unsubmitted_homework_comes_before_a_new_topic()
    {
        var row = new StudentProgress { Subject = "russian", Level = "A0", LessonIndex = 1 };
        var hw = new HomeworkTask { Subject = "russian", Topic = "Kirill alifbosi", GenState = 1 };
        var brief = LessonPlan.Brief("russian", row, null, lessonEnd: false, openHomework: hw);
        Assert.Contains("TOPSHIRILMAGAN", brief);
        Assert.Contains("Yangi mavzuni BOSHLAMA", brief);
        Assert.DoesNotContain("## DARS (QAT'IY REJA)", brief);
        Assert.Contains("Uy ishi: Kirill alifbosi", brief);
    }

    [Fact]
    public void Ending_a_lesson_again_without_homework_gives_no_new_homework()
    {
        var hw = new HomeworkTask { Subject = "russian", Topic = "Kirill alifbosi", GenState = 1 };
        var brief = LessonPlan.Brief("russian", new StudentProgress { Level = "A0" }, null, lessonEnd: true, openHomework: hw);
        Assert.Contains("DARS YAKUNLANMADI", brief);
        Assert.Contains("BERILMAYDI", brief);
    }

    [Fact]
    public void Submitted_or_failed_homework_does_not_block_the_lesson()
    {
        var row = new StudentProgress { Subject = "russian", Level = "A0", LessonIndex = 1 };
        var done = new HomeworkTask { Topic = "x", GenState = 1, SubmittedAt = DateTimeOffset.UtcNow };
        var broken = new HomeworkTask { Topic = "x", GenState = 2 };
        Assert.Contains("## DARS (QAT'IY REJA)", LessonPlan.Brief("russian", row, null, false, done));
        Assert.Contains("## DARS (QAT'IY REJA)", LessonPlan.Brief("russian", row, null, false, broken));
    }

    [Fact]
    public void Both_personas_are_a_human_language_teacher_with_a_life()
    {
        foreach (var p in new[] { MentorPersona.System("uz-UZ", "strict"), MentorPersona.Compact("uz-UZ", "strict") })
        {
            Assert.Contains("TIL O'QITUVCHISISAN", p);          // still a language teacher (other subjects' tasks refused)
            Assert.Contains("TIRIK INSONDEK", p);               // small talk answered warmly, not cut off
            Assert.Contains("MOMIQ", p);                        // knows its own cat
            Assert.DoesNotContain("BAJARMA. Bitta qisqa", p);   // the old hard refusal is gone
        }
    }

    private static HomeworkContent Sample() => new(
        new ReadingPart("My day", "I get up at seven.", [new McqItem("When?", ["6", "7", "8", "9"], 1, "seven = 7")]),
        [.. Enumerable.Range(0, 6).Select(i => new McqItem($"Q{i}", ["a", "b", "c", "d"], i % 4, "why"))],
        [new WritingItem("Write 3 sentences about your day.", "Use Present Simple")]);

    [Theory]
    [InlineData("Меня зовут Анна", "russian", true)]
    [InlineData("I agree", "russian", false)]
    [InlineData("I agree", "english", true)]
    [InlineData("Здравствуйте", "english", false)]
    [InlineData("123", "english", false)]
    public void Mistakes_stay_in_their_own_language(string correct, string subject, bool expected) =>
        Assert.Equal(expected, HomeworkService.BelongsTo(correct, subject));

    [Fact]
    public void Homework_with_two_identical_options_is_dropped()
    {
        var good = Sample().Tests;                                         // 6 fine questions
        var c = Sample() with { Tests = [.. good, new McqItem("Q", ["А", "а", "Б", "В"], 0, null)] };
        Assert.Equal(good.Count, HomeworkService.Validate(c).Tests.Count);
    }

    [Fact]
    public void Homework_cannot_be_handed_in_half_done()
    {
        var c = Sample();
        List<int?> six = [0, 1, 2, 3, 0, 1];
        Assert.Null(HomeworkService.Missing(c, new([1], six, ["А — арбуз, Б — банан, В — вода"])));
        Assert.Contains("yozma", HomeworkService.Missing(c, new([1], six, [""])));
        Assert.Contains("yozma", HomeworkService.Missing(c, new([1], six, ["bilmayman"])));
        Assert.Contains("2 ta savol", HomeworkService.Missing(c, new([null], [0, 1, 2, 3, 0], ["I get up at seven every day"])));
        Assert.NotNull(HomeworkService.Missing(c, new(null, null, null)));
    }

    [Fact]
    public void Student_never_sees_the_answers_before_submitting()
    {
        var json = JsonSerializer.Serialize(HomeworkService.PublicView(Sample()), HomeworkService.Json);
        Assert.DoesNotContain("\"answer\"", json);
        Assert.DoesNotContain("explain", json);
        Assert.Contains("I get up at seven.", json);
    }

    [Fact]
    public void Broken_ai_output_is_cleaned_or_rejected()
    {
        var bad = new HomeworkContent(null,
            [new McqItem("ok", ["a", "b", "c", "d"], 2), new McqItem("answer out of range", ["a", "b"], 5),
             new McqItem("", ["a", "b"], 0), new McqItem("ok2", ["a", "b", "", "c"], 1),
             new McqItem("ok3", ["a", "b"], 0), new McqItem("ok4", ["a", "b"], 1)],
            [new WritingItem("")]);
        var clean = HomeworkService.Validate(bad);
        Assert.Equal(4, clean.Tests.Count);                     // the two broken questions are dropped
        Assert.Empty(clean.Writing);
        Assert.Throws<InvalidDataException>(() => HomeworkService.Validate(new HomeworkContent(null, [], [])));
    }
}
