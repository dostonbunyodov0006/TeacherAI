namespace UstozAI.Api.Services.Learning;

/// <summary>
/// What Teacher teaches: English or Russian, level A0 ("0 dan") … C2, a fixed sequence of lesson topics per level.
/// Teacher takes the next topic each lesson (<c>StudentProgress.LessonIndex</c>); after the last one it starts a
/// review round of the same level until the student (or Teacher) moves up.
/// </summary>
public static class Syllabus
{
    public static readonly string[] Subjects = ["english", "russian"];
    public static readonly string[] Levels = ["A0", "A1", "A2", "B1", "B2", "C1", "C2"];

    public static bool IsSubject(string? s) => s is not null && Subjects.Contains(s);
    public static bool IsLevel(string? l) => l is not null && Levels.Contains(l);

    public static string SubjectName(string subject) => subject == "russian" ? "rus tili" : "ingliz tili";
    public static string SubjectLocale(string subject) => subject == "russian" ? "ru-RU" : "en-US";

    public static string LevelName(string level) => level switch
    {
        "A0" => "0 dan (boshlang'ich)",
        "A1" => "A1 (elementar)",
        "A2" => "A2 (boshlang'ich-o'rta)",
        "B1" => "B1 (o'rta)",
        "B2" => "B2 (o'rtadan yuqori)",
        "C1" => "C1 (ilg'or)",
        "C2" => "C2 (mukammal)",
        _ => level,
    };

    /// <summary>How Teacher talks at this level (language of explanations, speed, vocabulary).</summary>
    public static string LevelStyle(string subject, string level)
    {
        var lang = subject == "russian" ? "ruscha" : "inglizcha";
        return level switch
        {
            "A0" or "A1" => $"tushuntirish O'ZBEKCHA, misollar {lang} + o'zbekcha tarjima; juda sodda so'zlar, sekin, bitta yangi narsa bir martada.",
            "A2" => $"tushuntirish asosan o'zbekcha, misollar {lang} (tarjima bilan); qisqa gaplar.",
            "B1" => $"tushuntirish yarmi {lang}, qiyin joyda o'zbekcha izoh; o'quvchini {lang} gapirishga undab tur.",
            "B2" => $"deyarli faqat {lang}; o'zbekcha faqat juda qiyin joyda.",
            _ => $"faqat {lang}, tabiiy sur'at, nozik ma'no farqlari, uslub (formal/informal).",
        };
    }

    private static readonly Dictionary<(string Subject, string Level), string[]> Topics = new()
    {
        [("english", "A0")] =
        [
            "Alifbo va harflar talaffuzi (ABC)", "Salomlashish va tanishish (Hello, my name is…)", "Raqamlar 1–100",
            "Ranglar va narsalar (colors, this/that)", "To be: I am / you are / he is", "Oila a'zolari (family)",
            "Kunlar, oylar, fasllar", "Vaqtni aytish (What time is it?)", "Ovqat va ichimliklar (I like / I don't like)",
            "Uy va xonalar (there is / there are)", "Kundalik ishlar (daily routine)", "Takrorlash: 0 dan A1 ga",
        ],
        [("english", "A1")] =
        [
            "Present Simple (I work / he works)", "Savol va inkor: do / does", "Have got / has got",
            "Can / can't (qobiliyat)", "Present Continuous (I am working)", "Present Simple va Continuous farqi",
            "Past Simple: to'g'ri fe'llar", "Past Simple: noto'g'ri fe'llar (go–went)", "Some / any, much / many",
            "Predloglar: in / on / at (joy va vaqt)", "Kelasi zamon: be going to", "Takrorlash: A1",
        ],
        [("english", "A2")] =
        [
            "Past Continuous (I was working)", "Present Perfect: ever / never / just", "Present Perfect va Past Simple",
            "Future: will va going to", "Sifat darajalari (bigger, the biggest)", "Modal fe'llar: must / have to / should",
            "First Conditional (If it rains, I will…)", "Gerund va infinitive (I like swimming / I want to swim)",
            "Phrasal verbs: kundalik 20 ta", "Relative clauses: who / which / that", "Passive: is made / was built",
            "Takrorlash: A2",
        ],
        [("english", "B1")] =
        [
            "Present Perfect Continuous", "Past Perfect (I had finished)", "Second Conditional (If I were…)",
            "Reported Speech (He said that…)", "Passive: barcha zamonlarda", "Used to / would / be used to",
            "Modal fe'llar: taxmin (must be / might be / can't be)", "Defining va non-defining relative clauses",
            "Phrasal verbs: ish va o'qish", "Collocations: make / do / take / get", "Fikr bildirish va bahslashish",
            "Takrorlash: B1 (IELTS 4.5–5.5)",
        ],
        [("english", "B2")] =
        [
            "Third Conditional va mixed conditionals", "Future Perfect va Future Continuous", "Wish / If only",
            "Inversion (Never have I…, Not only…)", "Causative: have / get something done", "Linking words: however, despite, whereas",
            "Advanced passive (It is said that…)", "Idiomalar: kundalik 20 ta", "Formal va informal yozuv",
            "IELTS Speaking Part 2 strategiyasi", "IELTS Writing Task 2: insho tuzilishi", "Takrorlash: B2 (IELTS 5.5–6.5)",
        ],
        [("english", "C1")] =
        [
            "Cleft sentences (What I need is…)", "Nuance: subtle modal meanings", "Advanced collocations va academic word list",
            "Discourse markers va cohesion", "Ellipsis va substitution", "Hedging (It could be argued that…)",
            "Idiomalar va phrasal verbs: ilg'or", "Academic writing: argument va counter-argument", "Paraphrasing texnikasi",
            "IELTS Reading: tez o'qish strategiyasi", "IELTS 7+ Speaking: fluency va lexical resource", "Takrorlash: C1",
        ],
        [("english", "C2")] =
        [
            "Stilistika: register va tone", "Murakkab sintaksis va uzun gaplar", "Kam uchraydigan idiomalar va proverbs",
            "Badiiy matn tahlili", "Nutqiy nozikliklar: irony, understatement", "Ilmiy uslub va citation tili",
            "Debat va ritorika", "Professional yozishma", "Ma'no farqlari: sinonimlar seriyasi", "Takrorlash: C2",
        ],
        [("russian", "A0")] =
        [
            "Kirill alifbosi: А–Я va o'qish qoidalari", "Salomlashish va tanishish (Здравствуйте, меня зовут…)",
            "Raqamlar 1–100", "Ranglar va narsalar (это / этот)", "Rodlar: он / она / оно (мужской, женский, средний)",
            "Oila (мама, папа, брат…) va «у меня есть»", "Hafta kunlari va oylar", "Vaqt: «Который час?»",
            "Ovqat va ichimliklar (я люблю / я не люблю)", "Uy va xonalar (где? здесь / там)",
            "Kundalik ishlar: fe'lning hozirgi zamoni", "Takrorlash: 0 dan A1 ga",
        ],
        [("russian", "A1")] =
        [
            "Fe'l tuslanishi: I va II tuslanish (читать, говорить)", "Ko'plik (стол – столы, книга – книги)",
            "Predlojniy padej: где? (в школе, на работе)", "Vinitelniy padej: что? кого? (я вижу маму)",
            "O'tgan zamon (читал, читала, читали)", "Kelasi zamon (буду читать)", "Harakat fe'llari: идти / ехать",
            "Sifatlar va rod bo'yicha moslashuv (новый, новая, новое)", "Egalik: мой / твой / его / её",
            "Savol so'zlari: кто, что, где, когда, почему", "Do'konda va kafeda dialog", "Takrorlash: A1",
        ],
        [("russian", "A2")] =
        [
            "Roditelniy padej: нет кого? чего?", "Datelniy padej: кому? (я звоню брату)", "Tvoritelniy padej: с кем? чем?",
            "Fe'l turlari: совершенный / несовершенный вид", "Harakat fe'llari: ходить / ездить, prefikslar при-, у-",
            "Buyruq mayli (читай, читайте)", "Qiyoslash darajasi (больше, лучше, самый)", "Raqam + ot (два стола, пять столов)",
            "Hollar: vaqt va sabab (потому что, поэтому)", "Telefonda va rasmiy murojaatda gapirish",
            "Kundalik iboralar va so'zlashuv", "Takrorlash: A2",
        ],
        [("russian", "B1")] =
        [
            "Barcha padejlar: birlik va ko'plik", "Shart mayli: бы (я бы хотел)", "Murakkab gaplar: который",
            "Ravishdosh va sifatdosh asoslari", "Harakat fe'llari: barcha prefikslar", "To'g'ri va ko'chirma gap",
            "Fikr bildirish: по-моему, я считаю", "Rasmiy va norasmiy uslub (ты / вы)", "Turg'un iboralar va maqollar",
            "Ish va o'qish mavzusida nutq", "Xat va e-mail yozish", "Takrorlash: B1",
        ],
        [("russian", "B2")] =
        [
            "Sifatdoshlar: faol va majhul", "Ravishdoshlar (читая, прочитав)", "Majhul nisbat (построен, был построен)",
            "Murakkab ergash gaplar", "Kirish so'zlar va bog'lovchilar", "Publitsistik uslub va yangiliklar tili",
            "Idiomalar va frazeologizmlar", "Bahs va munozara tili", "Biznes rus tili asoslari", "Esse yozish",
            "Takrorlash: B2",
        ],
        [("russian", "C1")] =
        [
            "Ilmiy uslub va termin tili", "Stilistik nozikliklar: sinonimlar va paronimlar", "Murakkab sintaksis",
            "Badiiy matn tahlili", "Rasmiy hujjatlar tili", "Ritorika va notiqlik", "Frazeologiya: ilg'or",
            "Taqdimot va nutq tayyorlash", "Annotatsiya va referat yozish", "Takrorlash: C1",
        ],
        [("russian", "C2")] =
        [
            "Adabiy tilning me'yorlari va istisnolar", "Badiiy uslub: klassik adabiyot parchalari", "Nutqiy ta'sir vositalari",
            "Ironiya, kinoya, so'z o'yinlari", "Professional tarjima asoslari", "Ilmiy maqola tili", "Takrorlash: C2",
        ],
    };

    public static IReadOnlyList<string> TopicsFor(string subject, string level) =>
        Topics.GetValueOrDefault((subject, level)) ?? Topics[(subject == "russian" ? "russian" : "english", "A0")];

    /// <summary>The topic of lesson <paramref name="index"/> (after the last one: a review round from the start).</summary>
    public static string Topic(string subject, string level, int index)
    {
        var t = TopicsFor(subject, level);
        var i = Math.Max(0, index);
        return i < t.Count ? t[i] : $"Takrorlash: {t[i % t.Count]}";
    }
}
