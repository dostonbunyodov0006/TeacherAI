using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace UstozAI.Api.Services.Pipeline;

/// <summary>Body actions the avatar can perform (contract: header.bodyAction.action).</summary>
public static class BodyActions
{
    public static readonly string[] All =
        ["none", "look_right", "look_left", "look_up", "look_down", "face_front", "sit", "stand", "lie_down", "drink_tea",
         "show_creator",    // shows the creator card (photo) on screen
         "close_curtains", "open_curtains", "jump", "hat_off", "hat_on", "scarf_off", "scarf_on", "call_cat", "release_cat"];
}

/// <summary>
/// Spoken commands to Teacher's body ("o'ngga qarang", "садись", "drink some tea", "hazillashdim", "Teacher!").
/// Recognised deterministically in uz / ru / en and answered instantly with a scripted reply in the same JSON
/// contract — no LLM round-trip, so the body reacts the moment Space is released. Anything not matched here
/// goes to the LLM, which can still choose a bodyAction itself.
/// </summary>
public static partial class CommandRouter
{
    public record Command(string Kind, string Action);

    /// <summary>Teacher's name as STT may write it in any of the three languages.</summary>
    [GeneratedRegex(@"\b(teacher|ticher|tichir|тичер|тичэр|учитель|ustoz|устоз)\b", RegexOptions.IgnoreCase)]
    public static partial Regex Name();

    private static readonly (Regex re, string kind, string action)[] Rules =
    [
        (R(@"(seni|sizni)\s+kim\s+(yarat|yasa|qil|tuz|dasturla|ixtiro)\w*|kim\s+(yaratgan|yasagan|tuzgan|dasturlagan)|yaratuvching|yaratuvchingiz|muallif\w*\s+kim|asoschi\w*\s+kim"
           + @"|кто\s+(тебя|вас)\s+(создал|сделал|написал|придумал|разработал)|твой\s+(создатель|автор|разработчик)|кто\s+твой\s+(создатель|автор)"
           + @"|who\s+(made|created|built|developed|programmed|wrote)\s+you|who\s+is\s+your\s+(creator|author|developer|maker)|your\s+(creator|author|maker)"), "creator", "show_creator"),
        (R(@"hazil(lash)?(dim|im)|hazil qildim|шучу|пошутил|прикол|just kidding|i was joking|i'?m joking|got you"), "joke", "face_front"),
        (R(@"choy\w*\s+(ich|ichi|ichib|ichasiz|iching|ichamiz|qil)|choy\s+ichib\s+ol|выпей\w*\s+ча|пей\w*\s+ча|попей\w*\s+ча|чаю|drink\w*\s+(some\s+)?tea|have\s+(some\s+)?tea|tea\s+time"), "tea", "drink_tea"),
        // home: curtains, clothes, the cat, a jump (before the generic posture / direction rules: "pastga qo'y" ≠ look down)
        (R(@"parda\w*\s+(yop|tort|tor|tushir)\w*|(yop|tort)\w*\s+parda\w*|закр\w*\s+(шторы|штору|занавес\w*)|задерн\w*|(close|draw)\s+(the\s+)?curtains?"), "curtains_close", "close_curtains"),
        (R(@"parda\w*\s+(och|ko['‘’ʻ`]?tar|yig)\w*|och\w*\s+parda\w*|откр\w*\s+(шторы|штору|занавес\w*)|раздвин\w*|open\s+(the\s+)?curtains?"), "curtains_open", "open_curtains"),
        (R(@"(shapka|qalpoq|telpak|do['‘’ʻ`]?ppi)\w*\s+(yech|ol\b|olib\s+qo['‘’ʻ`]?y)\w*|(yech|olib\s+tashla)\w*\s+(shapka|qalpoq)\w*|сним\w*\s+(шапк\w*|шляп\w*)|take\s+off\s+(your\s+|the\s+)?(hat|beanie|cap)|(hat|beanie)\s+off"), "hat_off", "hat_off"),
        (R(@"(shapka|qalpoq|telpak)\w*\s+kiy\w*|kiy\w*\s+(shapka|qalpoq)\w*|над[еe]н\w*\s+(шапк\w*|шляп\w*)|put\s+on\s+(your\s+|the\s+|a\s+)?(hat|beanie|cap)"), "hat_on", "hat_on"),
        (R(@"(sharf|sharif|sharv)\w*\s+(yech|ol\b|olib\s+qo['‘’ʻ`]?y)\w*|(yech|olib\s+tashla)\w*\s+(sharf|sharif)\w*|сним\w*\s+шарф\w*|take\s+off\s+(your\s+|the\s+)?scarf|scarf\s+off"), "scarf_off", "scarf_off"),
        (R(@"(sharf|sharif|sharv)\w*\s+(kiy|o['‘’ʻ`]?ra|tak)\w*|kiy\w*\s+(sharf|sharif)\w*|над[еe]н\w*\s+шарф\w*|put\s+on\s+(your\s+|the\s+|a\s+)?scarf"), "scarf_on", "scarf_on"),
        (R(@"(mushuk|mushug|pishak|pishik)\w*\s+((pastga|yerga)\s+)?(qo['‘’ʻ`]?yib\s+yubor|qo['‘’ʻ`]?yvor|tushir|yerga\s+qo['‘’ʻ`]?y|bo['‘’ʻ`]?shat|qo['‘’ʻ`]?y)\w*|^\s*(qo['‘’ʻ`]?yib\s+yubor|qo['‘’ʻ`]?yvor)\w*|отпусти\w*|опусти\w*\s+(кошк\w*|кот\w*)|let\s+(it|him|her|the\s+cat)\s+go|put\s+(it|him|her|the\s+cat)\s+down"), "cat_release", "release_cat"),
        (R(@"(mushuk|mushug|pishak|pishik)\w*\s+(chaqir|olib\s+kel|kel|ol\b|sila|erkala|qo['‘’ʻ`]?lga|ko['‘’ʻ`]?tar)\w*|(chaqir|sila|erkala)\w*\s+(mushu|pishak)\w*|pish[- ]?pish|позов\w*\s+(кошк\w*|кот\w*)|(возьми|погладь)\w*\s+(кошк\w*|кот\w*)|кис[- ]?кис|call\s+(the\s+|your\s+)?(cat|kitty)|(pet|hold|pick\s+up)\s+(the\s+|your\s+)?(cat|kitty)"), "cat_call", "call_cat"),
        (R(@"\bsakra\w*|\bsakrab\w*|прыг\w*|подпрыг\w*|\bjump\w*|\bhop\b"), "jump", "jump"),
        (R(@"\byot(ing|gin|ib\s+ol|sang)?\b|\bdam\s+ol(ing|gin|ib\s+ol)?\b|ляг\w*|ложи\w*|прилеч|lie\s+down|lay\s+down|take\s+a\s+nap"), "lie", "lie_down"),
        (R(@"o['‘’ʻ`]?tir(ing|gin|ib\s+ol)?\b|садис\w*|сядь\w*|присяд\w*|sit\s+down|\bsit\b|take\s+a\s+seat"), "sit", "sit"),
        (R(@"\btur(ing|gin|ib\s+tur)?\b|o['‘’ʻ`]?rningizdan\s+tur|встан\w*|вставай\w*|stand\s+up|get\s+up"), "stand", "stand"),
        // a bare direction is enough: "o'ngga", "onga qara", "tepaga", "pasga qarang", "yerga qaragin" …
        (R(@"\b(o['‘’ʻ`]?n+g+a|onga|ongga)\b|o['‘’ʻ`]?ng\s+tomonga|направо|вправо|вправ\w*\s+посмотр|look\s+(to\s+the\s+)?right|turn\s+right"), "look", "look_right"),
        (R(@"\bchapga\b|chap\s+tomonga|налево|влево|look\s+(to\s+the\s+)?left|turn\s+left"), "look", "look_left"),
        (R(@"\b(tepaga|tepaga\w*|yuqoriga|osmonga|shiftga|tepani)\b|вверх|наверх|look\s+up"), "look", "look_up"),
        (R(@"\b(pastga|pasga|pastka|yerga|polga|pastni)\b|вниз|look\s+down"), "look", "look_down"),
        (R(@"menga\s+qara|bu\s+yoqqa\s+qara|посмотри\s+на\s+меня|look\s+at\s+me"), "look", "face_front"),
    ];

    private static Regex R(string p) => new(p, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    /// <summary>
    /// Returns a command if the utterance is (mainly) a body command, or just Teacher's name ("Teacher!", "Teacher, salom").
    /// Long sentences that merely contain a keyword ("men o'tirib dars qildim…") are left to the LLM.
    /// </summary>
    public static Command? Match(string text)
    {
        var t = text.Trim();
        if (t.Length == 0) return null;
        var words = t.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;
        foreach (var (re, kind, action) in Rules)
            if (re.IsMatch(t) && (words <= 8 || kind == "creator")) return new Command(kind, action);
        // A greeting ("salom", "Teacher, salom", "привет", "hi there") → return the greeting, don't "answer a question".
        var noName = Name().Replace(t, "").Trim(' ', ',', '.', '!', '?', '-', '—');
        if (noName.Length > 0 && GreetingOnly().IsMatch(noName) && words <= 6) return new Command("greet", "face_front");
        // Only the name → "Labbay?" — the student is calling Teacher.
        var rest = Name().Replace(t, "").Trim(' ', ',', '.', '!', '?', '-', '—');
        if (Name().IsMatch(t) && (rest.Length == 0 || Greeting().IsMatch(rest)) && words <= 4) return new Command("call", "face_front");
        return null;
    }

    [GeneratedRegex(@"^(salom|assalomu\s+alaykum|hey|hi|hello|привет|здравствуй\w*|eshityapsizmi|ты\s+тут|are\s+you\s+there)\W*$", RegexOptions.IgnoreCase)]
    private static partial Regex Greeting();

    /// <summary>The whole (name-less) utterance is a greeting / "how are you".</summary>
    [GeneratedRegex(@"^(salom(\s+aleykum|\s+alaykum)?|assalomu?\s+alaykum|va\s+alaykum\s+assalom|xayrli\s+(tong|kun|kech)|qalaysiz|qalaysan|yaxshimisiz|yaxshimisan|ishlar\s+qalay|privet|привет|здравствуй\w*|добрый\s+(день|вечер)|доброе\s+утро|как\s+дела|hi|hey|hello|good\s+(morning|afternoon|evening)|how\s+are\s+you)([\s,!.?]+(ustoz|teacher|qalaysiz|как\s+дела|how\s+are\s+you|there))*[\s!.?)]*$", RegexOptions.IgnoreCase)]
    private static partial Regex GreetingOnly();

    // ---------------------------------------------------------------- replies
    private static readonly Dictionary<string, Dictionary<string, string[]>> Say = new()
    {
        ["uz-UZ"] = new()
        {
            ["curtains_close"] = ["Xo'p, pardani yopaman. Endi diqqat faqat darsda!", "Mayli, pardani tortib qo'yaman."],
            ["curtains_open"] = ["Mana, pardani ochdim — yorug' bo'ldi!", "Xo'p, ochaman. Tashqari qanday chiroyli!"],
            ["jump"] = ["Hop! Mana, sakradim!", "Hop-hop! Robotlar ham sakray oladi!"],
            ["hat_off"] = ["Xo'p, shapkamni yechdim.", "Mayli, shapkani olib qo'ydim — xonada issiq."],
            ["hat_on"] = ["Mana, shapkamni kiydim!", "Xo'p, shapkani kiyaman."],
            ["scarf_off"] = ["Xo'p, sharfimni yechdim.", "Mayli, sharfni olib qo'ydim."],
            ["scarf_on"] = ["Mana, sharfimni o'radim!", "Xo'p, sharfni taqaman."],
            ["cat_call_before"] = ["Pish-pish! Kel, Momiq, kel!", "Momiq! Pish-pish, kel bu yoqqa!"],
            ["cat_call_after"] = ["Mana u, erkatoyim… Eshityapsanmi, qanday xurrak otyapti?", "Qara, qanday erkalanyapti! Mushugim Momiq."],
            ["cat_release"] = ["Xo'p, bor, Momiq. Joyingga bor.", "Mayli, qo'yib yubordim — bor, uxla."],
            ["look"] = ["Qani? Qayerda?", "Nima bor u yoqda? Qani?", "Qani-qani? Hech narsa ko'rinmayapti-ku…"],
            ["joke"] = ["Eh, dalbay! Men rostdan qarabman-a…", "Eh, dalbay-ey! Ustozingni aldaysanmi?", "Hmm, hazilkash… Xo'p, darsga qaytamiz."],
            ["sit"] = ["Xo'p, o'tiraman.", "Mayli, bir o'tiraylik."],
            ["stand"] = ["Turdim! Qani, ishga.", "Xo'p, turdim."],
            ["lie"] = ["Oh, rohat… Faqat besh daqiqa, keyin dars!", "Mayli, bir cho'zilay… lekin uxlab qolmayman!"],
            ["tea_before"] = ["Choy? Juda soz, bir piyola ichay."],
            ["tea_after"] = ["Ahh, zo'r choy ekan! Xo'sh, endi darsni boshlaymiz!"],
            ["call"] = ["Labbay? Eshitaman, gapir.", "Ha, shu yerdaman. Nima gap?", "Labbay! Qulog'im senda."],
            ["greet"] = ["Va alaykum assalom! Yaxshimisan? Bugun nimani o'rganamiz?", "Salom-salom! Kayfiyatlar qalay? Darsga tayyormisan?",
                         "Assalomu alaykum! Ko'rib turganimdan xursandman. Qani, nimadan boshlaymiz?"],
            ["creator"] = ["Meni Doston Bunyodov Bunyodovich yaratgan. Men C# va .NET dasturlash tilida yozilganman. Mana, u kishining rasmi!"],
        },
        ["ru-RU"] = new()
        {
            ["curtains_close"] = ["Хорошо, закрою шторы. Теперь только урок!", "Ладно, задёрну шторы."],
            ["curtains_open"] = ["Вот, открыл шторы — стало светло!", "Хорошо, открываю. Как красиво на улице!"],
            ["jump"] = ["Хоп! Вот, прыгнул!", "Хоп-хоп! Роботы тоже умеют прыгать!"],
            ["hat_off"] = ["Хорошо, снял шапку.", "Ладно, сниму шапку — в комнате тепло."],
            ["hat_on"] = ["Вот, надел шапку!", "Хорошо, надеваю шапку."],
            ["scarf_off"] = ["Хорошо, снял шарф.", "Ладно, сниму шарф."],
            ["scarf_on"] = ["Вот, повязал шарф!", "Хорошо, надену шарф."],
            ["cat_call_before"] = ["Кис-кис! Иди сюда, Момик!", "Момик! Кис-кис, иди ко мне!"],
            ["cat_call_after"] = ["Вот он, мой ласковый… Слышишь, как мурчит?", "Смотри, как ластится! Это мой кот Момик."],
            ["cat_release"] = ["Ну, беги, Момик. Иди на своё место.", "Ладно, отпустил — иди поспи."],
            ["look"] = ["Где? Что там?", "Куда смотреть? Где?", "Где-где? Ничего не вижу…"],
            ["joke"] = ["Эх, балбес! А я ведь правда посмотрел…", "Эх ты, шутник! Учителя обманываешь?", "Хм, шутник… Ладно, вернёмся к уроку."],
            ["sit"] = ["Хорошо, сажусь.", "Ладно, присяду."],
            ["stand"] = ["Встал! Ну, за работу.", "Хорошо, встаю."],
            ["lie"] = ["Ох, благодать… Только пять минут, потом урок!", "Ладно, прилягу… но спать не буду!"],
            ["tea_before"] = ["Чай? Отлично, выпью пиалу."],
            ["tea_after"] = ["Ах, хороший чай! Ну что ж, начнём урок!"],
            ["call"] = ["Да? Слушаю тебя.", "Я здесь. Что случилось?", "Да-да, я весь внимание."],
            ["greet"] = ["Привет-привет! Как настроение? Чем сегодня займёмся?", "Здравствуй! Рад тебя видеть. С чего начнём?",
                         "Привет! Готов к уроку?"],
            ["creator"] = ["Меня создал Достон Бунёдов Бунёдович. Я написан на C# и .NET. Вот его фотография!"],
        },
        ["en-US"] = new()
        {
            ["curtains_close"] = ["Okay, I'll close the curtains. Now — focus on the lesson!", "Sure, let me draw the curtains."],
            ["curtains_open"] = ["There, curtains open — much brighter!", "Okay, opening them. Look how lovely it is outside!"],
            ["jump"] = ["Hop! There, I jumped!", "Hop-hop! Robots can jump too!"],
            ["hat_off"] = ["Okay, hat off.", "Sure, I'll take my hat off — it's warm in here."],
            ["hat_on"] = ["There, hat on!", "Okay, putting my hat on."],
            ["scarf_off"] = ["Okay, scarf off.", "Sure, I'll take my scarf off."],
            ["scarf_on"] = ["There, scarf on!", "Okay, putting my scarf on."],
            ["cat_call_before"] = ["Here, kitty kitty! Come here, Momiq!", "Momiq! Come here, kitty!"],
            ["cat_call_after"] = ["Here he is, my sweetie… Can you hear him purring?", "Look how cuddly he is! This is my cat Momiq."],
            ["cat_release"] = ["Off you go, Momiq. Back to your spot.", "Okay, I let him go — go have a nap."],
            ["look"] = ["Where? What's over there?", "Where am I looking? Where?", "Where, where? I don't see anything…"],
            ["joke"] = ["Ugh, you goof! I actually looked…", "Oh, you prankster! Fooling your teacher, huh?", "Hmm, a comedian… Fine, back to the lesson."],
            ["sit"] = ["Alright, I'll sit down.", "Sure, let me take a seat."],
            ["stand"] = ["Up I get! Back to work.", "Okay, standing up."],
            ["lie"] = ["Ahh, bliss… Just five minutes, then the lesson!", "Fine, I'll lie down… but I won't fall asleep!"],
            ["tea_before"] = ["Tea? Lovely, I'll have a cup."],
            ["tea_after"] = ["Ahh, great tea! Right, let's start the lesson!"],
            ["call"] = ["Yes? I'm listening.", "I'm here. What's up?", "Yes, yes — all ears."],
            ["greet"] = ["Hey, hello! How are you doing? What shall we learn today?", "Hi there! Good to see you. Where do we start?",
                         "Hello! Ready for today's lesson?"],
            ["creator"] = ["I was created by Doston Bunyodov Bunyodovich. I'm built with C# and .NET. Here's his photo!"],
        },
    };

    private static string Pick(string lang, string key)
    {
        var arr = (Say.GetValueOrDefault(lang) ?? Say["uz-UZ"])[key];
        return arr[Random.Shared.Next(arr.Length)];
    }

    /// <summary>Scripted reply in the v2 JSON contract (with bodyAction in the header).</summary>
    public static async IAsyncEnumerable<string> StreamAsync(Command cmd, string lang, int rage, string? activeTopic,
        [EnumeratorCancellation] CancellationToken ct)
    {
        await Task.Yield();
        object Seg(string type, string emotion, string text, int intensity = 1) => new { type, emotion, text, intensity };
        object Cue(string cue, int segment, double at) => new { cue, segment, at };

        string emotion; object[] segs; object[] cues; int beforeSegment = -1; var newRage = rage;
        switch (cmd.Kind)
        {
            case "look":
                emotion = "thinking";
                segs = [Seg("speech", "thinking", Pick(lang, "look"))];
                cues = [Cue("surprised_brow_raise", 0, 0.1)];
                break;
            case "joke":
                emotion = "mocking"; newRage = Math.Min(10, rage + 1);
                segs = [Seg("scoff_sfx", "mocking", "Hmph!", 2), Seg("speech", "mocking", Pick(lang, "joke"))];
                cues = [Cue("exasperated_roll", 0, 0.0), Cue("head_shake", 1, 0.3)];
                break;
            case "tea":
                // sip first (client waits on the action before segment 1), then the line about starting the lesson
                emotion = "teaching"; beforeSegment = 1;
                segs = [Seg("speech", "teaching", Pick(lang, "tea_before")), Seg("speech", "teaching", Pick(lang, "tea_after"))];
                cues = [Cue("mouth_smile", 1, 0.0)];
                break;
            case "lie":
                emotion = "shy_flustered";
                segs = [Seg("sigh_sfx", "neutral", "Ahh…", 1), Seg("speech", "neutral", Pick(lang, "lie"))];
                cues = [Cue("slow_blink", 1, 0.3)];
                break;
            case "cat_call":
                // call first, the cat comes and jumps into the lap (client waits on it), then the line about it
                emotion = "teaching"; beforeSegment = 1; newRage = Math.Max(0, rage - 2);
                segs = [Seg("speech", "encouraging", Pick(lang, "cat_call_before")), Seg("speech", "encouraging", Pick(lang, "cat_call_after"))];
                cues = [Cue("mouth_smile", 1, 0.0), Cue("slow_blink", 1, 0.5)];
                break;
            case "jump":
                emotion = "encouraging";
                segs = [Seg("speech", "encouraging", Pick(lang, "jump"))];
                cues = [Cue("mouth_smile", 0, 0.2), Cue("brow_raise", 0, 0.0)];
                break;
            case "creator":
                emotion = "teaching"; beforeSegment = -1; newRage = Math.Max(0, rage - 3);   // a proud, warm moment
                segs = [Seg("speech", "encouraging", Pick(lang, "creator"))];
                cues = [Cue("mouth_smile", 0, 0.1), Cue("head_nod", 0, 0.6)];
                break;
            case "greet":
                emotion = "neutral"; newRage = Math.Max(0, rage - 1);
                segs = [Seg("speech", "encouraging", Pick(lang, "greet"))];
                cues = [Cue("mouth_smile", 0, 0.0), Cue("head_nod", 0, 0.25)];
                break;
            case "call":
                emotion = "neutral";
                segs = [Seg("speech", "neutral", Pick(lang, "call"))];
                cues = [Cue("head_nod", 0, 0.1), Cue("brow_raise", 0, 0.0)];
                break;
            default:                                  // sit / stand
                emotion = "neutral";
                segs = [Seg("speech", "neutral", Pick(lang, cmd.Kind))];
                cues = [Cue("head_nod", 0, 0.2)];
                break;
        }

        var reply = new
        {
            emotion, rageLevel = newRage, shyLevel = 0, userMood = cmd.Kind == "joke" ? "amused" : "neutral", replyLanguage = lang,
            eyeAndFaceCues = cues, pivotToTopic = activeTopic ?? "",
            bodyAction = new { action = cmd.Action, beforeSegment },
            speechSegments = segs,
            safety = new { category = "none", note = "" },
            imageRequest = new { action = "none", prompt = "", count = 1, sourceImageIndex = 0 },
            boardContent = new { show = false, type = "grammar", title = "", markdownBody = "", highlightWords = Array.Empty<string>() },
            quiz = new { active = false, question = "", expectedAnswer = "", timeLimitSeconds = 10 },
            quizResult = new { graded = false, correct = false, feedback = "" },
            mistakes = Array.Empty<object>(), homeworkUpdates = Array.Empty<object>(), assignHomework = Array.Empty<object>(),
            progressUpdates = Array.Empty<object>(), testResults = Array.Empty<object>(),
        };
        yield return JsonSerializer.Serialize(reply);
    }
}
