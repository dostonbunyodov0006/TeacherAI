using System.Text;
using System.Text.RegularExpressions;

namespace UstozAI.Api.Services.Speech;

/// <summary>
/// Splits one spoken sentence into runs by language, so an Uzbek explanation with an English/Russian example is read by
/// two voices: "Masalan: «I work every day» — men har kuni ishlayman." → [uz "Masalan:", en "«I work every day»", uz "— men …"].
/// Target-language text is marked by the teacher with «guillemets»; Russian (Cyrillic) is also found without them.
/// </summary>
public static partial class LanguageRuns
{
    public record Run(string Text, string Lang);

    public static IReadOnlyList<Run> Split(string sentence, string baseLang, string? targetLang)
    {
        if (string.IsNullOrWhiteSpace(sentence)) return [];
        baseLang = LanguageSupport.Normalize(baseLang);
        if (targetLang is null || LanguageSupport.Normalize(targetLang) == baseLang) return [new(sentence, baseLang)];
        targetLang = LanguageSupport.Normalize(targetLang);

        var pieces = new List<Run>();
        var pos = 0;
        foreach (Match m in Quoted().Matches(sentence))
        {
            if (m.Index > pos) Outside(sentence[pos..m.Index], baseLang, targetLang, pieces);
            var inner = m.Groups[1].Value;
            var lang = IsRussian(inner) ? LanguageSupport.Russian : targetLang;
            pieces.Add(new(m.Value, lang));
            pos = m.Index + m.Length;
        }
        if (pos < sentence.Length) Outside(sentence[pos..], baseLang, targetLang, pieces);

        // no marks at all, but the whole sentence is plainly English (teacher speaking English) → one English run
        if (pieces.Count == 1 && pieces[0].Lang == baseLang && targetLang == LanguageSupport.English
            && baseLang == LanguageSupport.Uzbek && LanguageSupport.Detect(sentence) == LanguageSupport.English)
            return [new(sentence, LanguageSupport.English)];
        return Normalize(pieces, baseLang);
    }

    /// <summary>Text outside «…»: in a Latin-script reply, a Cyrillic stretch (no Uzbek ў/қ/ғ/ҳ) is Russian.</summary>
    private static void Outside(string text, string baseLang, string targetLang, List<Run> pieces)
    {
        if (targetLang != LanguageSupport.Russian || baseLang == LanguageSupport.Russian) { pieces.Add(new(text, baseLang)); return; }
        var pos = 0;
        foreach (Match m in Cyrillic().Matches(text))
        {
            if (!IsRussian(m.Value)) continue;
            if (m.Index > pos) pieces.Add(new(text[pos..m.Index], baseLang));
            pieces.Add(new(m.Value, LanguageSupport.Russian));
            pos = m.Index + m.Length;
        }
        if (pos < text.Length) pieces.Add(new(text[pos..], baseLang));
    }

    private static bool IsRussian(string s)
    {
        int cyr = 0, lat = 0;
        foreach (var ch in s.ToLowerInvariant())
        {
            if (ch is 'ў' or 'қ' or 'ғ' or 'ҳ') return false;              // Uzbek Cyrillic
            if (ch is >= 'а' and <= 'я' or 'ё') cyr++;
            else if (ch is >= 'a' and <= 'z') lat++;
        }
        return cyr >= 2 && cyr > lat;
    }

    /// <summary>Glue punctuation-only bits to a neighbour, merge equal neighbours, trim.</summary>
    private static List<Run> Normalize(List<Run> pieces, string baseLang)
    {
        var outp = new List<Run>();
        foreach (var p in pieces)
        {
            if (p.Text.Length == 0) continue;
            var hasLetters = p.Text.Any(char.IsLetterOrDigit);
            if (outp.Count > 0 && (!hasLetters || outp[^1].Lang == p.Lang))
                outp[^1] = outp[^1] with { Text = outp[^1].Text + p.Text };
            else if (!hasLetters) outp.Add(p with { Lang = baseLang });
            else outp.Add(p);
        }
        // a leading punctuation-only run joins the next one
        if (outp.Count > 1 && !outp[0].Text.Any(char.IsLetterOrDigit))
        {
            outp[1] = outp[1] with { Text = outp[0].Text + outp[1].Text };
            outp.RemoveAt(0);
        }
        return outp.Select(r => r with { Text = r.Text.Trim() }).Where(r => r.Text.Length > 0).ToList();
    }

    [GeneratedRegex("«([^»]{1,300})»")] private static partial Regex Quoted();
    [GeneratedRegex(@"[А-Яа-яЁёЎўҚқҒғҲҳ][А-Яа-яЁёЎўҚқҒғҲҳ0-9\s,\-—!?.:;'""]*[А-Яа-яЁёЎўҚқҒғҲҳ0-9!?.]|[А-Яа-яЁё]")]
    private static partial Regex Cyrillic();
}
