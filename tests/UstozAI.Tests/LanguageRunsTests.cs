using UstozAI.Api.Services.Speech;
using Xunit;

namespace UstozAI.Tests;

public class LanguageRunsTests
{
    [Fact]
    public void Quoted_english_example_gets_an_english_voice()
    {
        var runs = LanguageRuns.Split("Masalan: «I work every day» — men har kuni ishlayman.", "uz-UZ", "en-US");
        Assert.Equal(3, runs.Count);
        Assert.Equal(("uz-UZ", "en-US", "uz-UZ"), (runs[0].Lang, runs[1].Lang, runs[2].Lang));
        Assert.Equal("«I work every day»", runs[1].Text);
    }

    [Fact]
    public void Cyrillic_russian_inside_uzbek_is_found_without_marks()
    {
        var runs = LanguageRuns.Split("Salomlashish: Здравствуйте, как дела? Takrorlang.", "uz-UZ", "ru-RU");
        Assert.Contains(runs, r => r.Lang == "ru-RU" && r.Text.Contains("Здравствуйте"));
        Assert.Equal("uz-UZ", runs[0].Lang);
    }

    [Fact]
    public void Uzbek_cyrillic_is_not_russian()
    {
        var runs = LanguageRuns.Split("Бу жуда яхши, қойил!", "uz-UZ", "ru-RU");
        Assert.All(runs, r => Assert.Equal("uz-UZ", r.Lang));
    }

    [Fact]
    public void No_subject_means_one_run() =>
        Assert.Single(LanguageRuns.Split("Masalan: «I work».", "uz-UZ", null));

    [Fact]
    public void Plain_english_sentence_is_spoken_in_english() =>
        Assert.Equal("en-US", Assert.Single(LanguageRuns.Split("Where do you live?", "uz-UZ", "en-US")).Lang);
}
