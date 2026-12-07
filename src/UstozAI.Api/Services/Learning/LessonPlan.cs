using UstozAI.Api.Data;
using UstozAI.Api.Services.Mentor;

namespace UstozAI.Api.Services.Learning;

/// <summary>The "## DARS" section of Teacher's brief: language, level, today's topic and the step-by-step plan.</summary>
public static class LessonPlan
{
    public static string Brief(string? subject, StudentProgress? row, HomeworkTask? lastHomework, bool lessonEnd)
    {
        if (subject is null)
            return """

                ## DARS
                O'quvchi hali qaysi tilni o'rganishini TANLAMAGAN. Qisqa salomdan keyin ekrandagi tanlovdan
                "English" yoki "Русский" ni va darajasini tanlashni so'ra. Tanlamaguncha dars boshlama.
                """;
        var level = Syllabus.IsLevel(row?.Level) ? row!.Level! : "A0";
        var index = row?.LessonIndex ?? 0;
        var topics = Syllabus.TopicsFor(subject, level);
        var topic = Syllabus.Topic(subject, level, index);
        var next = Syllabus.Topic(subject, level, index + 1);
        var b = new System.Text.StringBuilder();
        b.AppendLine();
        b.AppendLine("## DARS (QAT'IY REJA)");
        b.AppendLine($"Fan: {Syllabus.SubjectName(subject)}. Daraja: {Syllabus.LevelName(level)}. " +
                     $"Bugungi mavzu ({Math.Min(index + 1, topics.Count)}/{topics.Count}-dars): {topic}.");
        b.AppendLine($"Gapirish uslubi: {Syllabus.LevelStyle(subject, level)}");
        b.AppendLine("Bosqichlar: 1) mavzuni qisqa tushuntir va doskaga yoz (boardContent); 2) 3–5 ta oddiy misol; " +
                     "3) o'quvchiga savollar ber, javobini tekshir, xatosini tuzat (mistakes); 4) mini-test (quiz) bilan mustahkamla; " +
                     "5) o'zlashtirgach \"Darsni yakunlash\" tugmasini bosishni taklif qil. Har javobda faqat BITTA keyingi qadam.");
        b.AppendLine($"pivotToTopic = \"{topic}\".");
        if (lastHomework is { Score: { } score })
            b.AppendLine($"Oxirgi uy ishi ({PromptData.Q(lastHomework.Topic ?? lastHomework.Title, 80)}): {score}/100. " +
                         (score >= 80 ? "Qisqa maqta." : score >= 50 ? "Qisqa ayt: yomon emas, lekin xatolar bor — darsda takrorlaymiz."
                                                         : "Qattiqroq ayt: uy ishi sust, bugun shu mavzuni ham mustahkamlaymiz."));
        if (lessonEnd)
            b.AppendLine($"DARS YAKUNI: o'quvchi darsni yakunladi. 2–3 gapda bugungi mavzuni xulosa qil, uy ishi tayyorlanayotganini " +
                         $"va u chap paneldagi \"Uy ishi\" bo'limida turishini ayt (o'qish matni, testlar, yozma topshiriq). " +
                         $"Keyingi dars mavzusi: {next}. Yangi narsa o'rgatma, quiz berma.");
        return b.ToString();
    }
}
