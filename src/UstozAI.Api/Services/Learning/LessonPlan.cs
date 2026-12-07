using UstozAI.Api.Data;
using UstozAI.Api.Services.Mentor;

namespace UstozAI.Api.Services.Learning;

/// <summary>The "## DARS" section of Teacher's brief: language, level, today's topic and the step-by-step plan.</summary>
public static class LessonPlan
{
    public static string Brief(string? subject, StudentProgress? row, HomeworkTask? lastHomework, bool lessonEnd,
                               HomeworkTask? openHomework = null)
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
        // The lesson was finished but its homework hasn't been handed in: the homework comes first, no new topic.
        if (openHomework is { SubmittedAt: null, GenState: not 2 } hw)
        {
            var hwTopic = PromptData.Q(hw.Topic ?? hw.Title, 80);
            var raw = hw.Topic ?? hw.Title;                              // lesson topics come from the syllabus, not the user
            var pivot = "Uy ishi: " + (raw.Length > 80 ? raw[..80] : raw).Replace("\"", "'");
            if (lessonEnd)
            {
                b.AppendLine("## DARS YAKUNLANMADI");
                b.AppendLine($"O'quvchi «Darsni yakunlash»ni bosdi, lekin \"{hwTopic}\" darsining uy ishi hali TOPSHIRILMAGAN. " +
                             "Yangi uy ishi BERILMAYDI va keyingi darsga o'tilmaydi. 2 gapda ayt: avval chap paneldagi «Uy ishi»ni bajarib " +
                             "«Topshirish»ni bossin, Teacher tekshiradi, keyin yangi darsga o'tamiz. Xulosa qilma, quiz berma.");
                b.AppendLine($"pivotToTopic = \"{pivot}\".");
                return b.ToString();
            }
            b.AppendLine("## UY ISHI HALI TOPSHIRILMAGAN (QAT'IY)");
            b.AppendLine($"O'quvchi \"{hwTopic}\" darsini yakunlagan, uy ishi berilgan ({hw.CreatedAt:yyyy-MM-dd}), lekin hali TOPSHIRMAGAN.");
            b.AppendLine("Qoidalar: 1) Yangi mavzuni BOSHLAMA, yangi qoida o'rgatma, quiz berma. " +
                         "2) Javobingni uy ishi bilan bog'la: \"Uy ishini qildingmi?\" deb so'ra yoki chap paneldagi «Uy ishi» bo'limini ochib, " +
                         "o'qish matni, test va yozma topshiriqni bajarib «Topshirish» tugmasini bosishni ayt. " +
                         "3) O'quvchi \"qildim\" desa — ishonma: tizim hali topshirilmaganini ko'rsatyapti, «Topshirish»ni bosishini so'ra; " +
                         "topshirgach Teacher o'zi tekshiradi va ball qo'yadi. " +
                         "4) Uy ishidagi savol bo'yicha yordam so'rasa — javobni to'g'ridan-to'g'ri aytma, qoidani eslatib yo'naltir. " +
                         "5) Boshqa mavzuda gapirsa — 1 gapda javob ber va uy ishiga qaytar. Uslubingga mos (qattiqqo'l/olovli bo'lsa talabchanroq).");
            b.AppendLine($"Uy ishi topshirilgandan keyin keyingi dars: {topic}.");
            b.AppendLine($"pivotToTopic = \"{pivot}\".");
            return b.ToString();
        }
        b.AppendLine("## DARS (QAT'IY REJA)");
        b.AppendLine($"Fan: {Syllabus.SubjectName(subject)}. Daraja: {Syllabus.LevelName(level)}. " +
                     $"Bugungi mavzu ({Math.Min(index + 1, topics.Count)}/{topics.Count}-dars): {topic}.");
        b.AppendLine($"Gapirish uslubi: {Syllabus.LevelStyle(subject, level)}");
        b.AppendLine("Bosqichlar: 1) mavzuni qisqa tushuntir va doskaga yoz (boardContent); 2) 3–5 ta oddiy misol; " +
                     "3) o'quvchiga savollar ber, javobini tekshir, xatosini tuzat (mistakes); 4) mini-test (quiz) bilan mustahkamla; " +
                     "5) o'zlashtirgach \"Darsni yakunlash\" tugmasini bosishni taklif qil. Har javobda faqat BITTA keyingi qadam.");
        b.AppendLine($"pivotToTopic = \"{topic}\".");
        if (lastHomework is { Score: { } score })
            b.AppendLine($"Oxirgi uy ishi ({PromptData.Q(lastHomework.Topic ?? lastHomework.Title, 80)}): {score}/100" +
                         (lastHomework.SubmittedAt is { } sub && DateTimeOffset.UtcNow - sub < TimeSpan.FromHours(6)
                             ? " (yaqinda topshirildi — dars boshida natijasini 1–2 gapda ayt va eng katta xatosini qisqa tushuntir). " : ". ") +
                         (score >= 80 ? "Qisqa maqta." : score >= 50 ? "Qisqa ayt: yomon emas, lekin xatolar bor — darsda takrorlaymiz."
                                                         : "Qattiqroq ayt: uy ishi sust, bugun shu mavzuni ham mustahkamlaymiz."));
        if (lessonEnd)
            b.AppendLine($"DARS YAKUNI: o'quvchi darsni yakunladi. 2–3 gapda bugungi mavzuni xulosa qil, uy ishi tayyorlanayotganini " +
                         $"va u chap paneldagi \"Uy ishi\" bo'limida turishini ayt (o'qish matni, testlar, yozma topshiriq). " +
                         $"Keyingi dars mavzusi: {next}. Yangi narsa o'rgatma, quiz berma.");
        return b.ToString();
    }
}
