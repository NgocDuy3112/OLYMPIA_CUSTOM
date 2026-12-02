using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Engine;

public partial class VeDichTurnTests
{
    [Fact]
    public void Star_IsRiengRuleOnly()
    {
        var chung = VeDichTurn.PickPhase1(
            VeDichTurn.CreateVeDich(Pool, [Player("a", 0)]), "a", "30-1");
        Assert.Equal("WRONG_PHASE_FOR_POWER", CodeOf(() =>
            VeDichTurn.DeclarePower(chung, "a", PowerKind.STAR)));
    }

    [Fact]
    public void Star_OnlyCurrentPlayerMayStage()
    {
        var (state, a) = RiengOpen();
        var other = state.Players.First(p => p.Id != a).Id;
        Assert.Equal("NOT_YOUR_TURN", CodeOf(() => VeDichTurn.DeclarePower(state, other, PowerKind.STAR)));
    }

    [Fact]
    public void Star_DeclaredAtOpenSpentAndNotReusable()
    {
        var (state, a) = RiengOpen();
        var withStar = StageOpen(state, a, PowerKind.STAR);
        Assert.Equal(PowerKind.STAR, withStar.Open!.Power);
        Assert.Empty(withStar.Players.First(p => p.Id == a).Powers.Available);
    }

    [Fact]
    public void Star_On40CorrectPlus60()
    {
        var (state, a) = RiengOpen();
        var s = StageOpen(state, a, PowerKind.STAR);
        s = ClockRanOut(s);
        var after = Resolve(s, true, null, Now);
        Assert.Equal(60, after.Players.First(p => p.Id == a).Score);
    }

    [Fact]
    public void Star_SpentEvenWhenWrong()
    {
        var (state, a) = RiengOpen();
        var staged = StageOpen(state, a, PowerKind.STAR);
        var after = Resolve(ClockRanOut(staged), false, null, Now);
        Assert.Equal(-40, after.Players.First(p => p.Id == a).Score);
        Assert.Empty(after.Players.First(p => p.Id == a).Powers.Available);
    }

    [Fact]
    public void Power_DeclaringAfterTheOpenIsRefused()
    {
        var s = TwoUp();
        var a = s.Players[0].Id;
        var opened = VeDichTurn.OpenPhase2Question(s, "40-1");

        Assert.Equal("ALREADY_OPEN", CodeOf(() => VeDichTurn.DeclarePower(opened, a, PowerKind.STAR)));
    }

    [Fact]
    public void Power_StagedPowerSurvivesTheOpen()
    {
        var s = TwoUp();
        var a = s.Players[0].Id;
        var powered = VeDichTurn.OpenPhase2Question(
            VeDichTurn.DeclarePower(s, a, PowerKind.STAR), "40-1");

        Assert.Equal(PowerKind.STAR, powered.Open!.Power);
        Assert.True(TurnOf(powered).Powers.UsedThisTurn);
        Assert.Empty(powered.Players.First(p => p.Id == a).Powers.Available);
    }

    [Fact]
    public void Power_FreshQuestionStartsUnlocked()
    {
        var s = TwoUp();
        var settled = ClockRanOut(VeDichTurn.OpenPhase2Question(s, "40-1"));
        var nextTurn = Resolve(settled, true, null, Now);
        var fresh = VeDichTurn.OpenPhase2Question(nextTurn, "50-1");
        Assert.False(fresh.Open!.Window.Locked);
    }

    [Fact]
    public void Staged_StarStagedWithoutSpendingOpenSpendsIt()
    {
        var (state, a) = RiengOpen();
        var staged = VeDichTurn.DeclarePower(state, a, PowerKind.STAR);
        Assert.Equal(PowerKind.STAR, TurnOf(staged).Powers.Staged!.Power);
        Assert.Equal([PowerKind.STAR], staged.Players.First(p => p.Id == a).Powers.Available);

        var opened = VeDichTurn.OpenPhase2Question(staged, "40-1");
        Assert.Equal(PowerKind.STAR, opened.Open!.Power);
        Assert.Null(TurnOf(opened).Powers.Staged);
        Assert.Empty(opened.Players.First(p => p.Id == a).Powers.Available);
    }

    [Fact]
    public void Staged_NoneIsNotAPick()
    {
        var (state, a, _) = RiengStaged();
        var none = VeDichTurn.DeclarePower(state, a, null);
        Assert.Null(TurnOf(none).Powers.Staged);
        Assert.NotEqual(true, TurnOf(none).Powers.UsedThisTurn);
        Assert.Equal([PowerKind.STAR], none.Players.First(p => p.Id == a).Powers.Available);

        var star = VeDichTurn.DeclarePower(none, a, PowerKind.STAR);
        Assert.Equal(PowerKind.STAR, TurnOf(star).Powers.Staged!.Power);
        Assert.Equal(true, TurnOf(star).Powers.UsedThisTurn);

        Assert.Equal("ONE_POWER_PER_TURN", CodeOf(() =>
            VeDichTurn.DeclarePower(star, a, PowerKind.STAR)));

        var opened = VeDichTurn.OpenPhase2Question(star, "40-1");
        Assert.Equal(PowerKind.STAR, opened.Open!.Power);
        Assert.Empty(opened.Players.First(p => p.Id == a).Powers.Available);
    }

    [Fact]
    public void Staged_OnlyCurrentPlayerAfterPicks()
    {
        var (state, a, b) = RiengStaged();
        Assert.Equal("NOT_YOUR_TURN", CodeOf(() => VeDichTurn.DeclarePower(state, b, PowerKind.STAR)));

        var bare = VeDichTurn.BeginPhase2(
            VeDichTurn.CreateVeDich(Pool, [Player("a", 0), Player("b", 0)]));
        // Nobody designated yet: the engine will not guess a seat, so powers are off.
        Assert.Equal("NO_TURN", CodeOf(() => VeDichTurn.DeclarePower(bare, a, PowerKind.STAR)));
        Assert.Equal("NOTHING_OPEN",
            CodeOf(() => VeDichTurn.DeclarePower(Designate(bare, a), a, PowerKind.STAR)));
    }

    [Fact]
    public void Staged_OnePowerPerTurn()
    {
        var (state, a, _) = RiengStaged();
        var star = VeDichTurn.DeclarePower(state, a, PowerKind.STAR);
        Assert.Equal(true, TurnOf(star).Powers.UsedThisTurn);

        Assert.Equal("ONE_POWER_PER_TURN", CodeOf(() =>
            VeDichTurn.DeclarePower(star, a, PowerKind.STAR)));
        var afterNone = VeDichTurn.DeclarePower(star, a, null);
        Assert.Null(TurnOf(afterNone).Powers.Staged);
        Assert.False(TurnOf(afterNone).Powers.UsedThisTurn);
        Assert.Equal([PowerKind.STAR], afterNone.Players.First(p => p.Id == a).Powers.Available);
        Assert.Equal(PowerKind.STAR, TurnOf(star).Powers.Staged!.Power);
    }

    [Fact]
    public void Staged_AbandoningTurnClearsUnspent()
    {
        var (state, a) = RiengOpen();
        var moved = VeDichTurn.AdvanceTurn(VeDichTurn.DeclarePower(state, a, PowerKind.STAR));
        Assert.Null(moved.Players.First(p => p.Id == a).Powers.Staged);
        Assert.NotEqual(true, moved.Players.First(p => p.Id == a).Powers.UsedThisTurn);
        Assert.Equal([PowerKind.STAR], moved.Players.First(p => p.Id == a).Powers.Available);
    }

    /// <summary>
    /// Luật: mỗi lượt thí sinh có đúng một power, cân nhắc lại được ở từng câu;
    /// huỷ trước khi mở câu thì trả lại; sang thí sinh khác thì nạp lại.
    /// </summary>
    [Fact]
    public void Staged_OnePowerPerTurn_UnstageRefunds_NextTurnRearms()
    {
        var (state, a, b) = RiengStaged();

        // Câu 1: không chọn — câu sau vẫn còn quyền.
        var opened1 = VeDichTurn.OpenPhase2Question(state, "40-1");
        var after1 = Resolve(ClockRanOut(opened1), true, null, Now);
        Assert.Equal([PowerKind.STAR], after1.Players.First(p => p.Id == a).Powers.Available);

        // Câu 2: chọn rồi huỷ — quyền được trả lại, chọn lại được.
        var staged = VeDichTurn.DeclarePower(after1, a, PowerKind.STAR);
        var canceled = VeDichTurn.DeclarePower(staged, a, null);
        Assert.Null(TurnOf(canceled).Powers.Staged);
        var star = VeDichTurn.DeclarePower(canceled, a, PowerKind.STAR);
        Assert.Equal(PowerKind.STAR, TurnOf(star).Powers.Staged!.Power);

        // Câu 2 dùng STAR: hết quyền cho cả lượt.
        var opened2 = VeDichTurn.OpenPhase2Question(star, "50-1");
        var after2 = Resolve(ClockRanOut(opened2), true, null, Now);
        Assert.Empty(after2.Players.First(p => p.Id == a).Powers.Available);
        Assert.Equal("POWER_UNAVAILABLE", CodeOf(() =>
            VeDichTurn.DeclarePower(after2, a, PowerKind.STAR)));

        // Sang thí sinh khác: quyền lại đầy.
        var next = Designate(VeDichTurn.AdvanceTurn(after2), b);
        Assert.Equal([PowerKind.STAR], TurnOf(next).Powers.Available);
    }

    [Fact]
    public void Staged_RefusesSpentPower()
    {
        var (state, a) = RiengOpen();
        var spent = state with
        {
            Players = state.Players.Select(p =>
                p.Id == a ? p with { Powers = p.Powers.Spend(PowerKind.STAR) } : p).ToList()
        };
        Assert.Equal("POWER_UNAVAILABLE", CodeOf(() =>
            VeDichTurn.DeclarePower(spent, a, PowerKind.STAR)));
    }

    [Fact]
    public void Staged_TheSpentPowerStaysSpentForTheRestOfTheTurn()
    {
        var (state, a, _) = RiengStaged();
        var s = VeDichTurn.OpenPhase2Question(
            VeDichTurn.DeclarePower(state, a, PowerKind.STAR), "40-1");
        s = Resolve(ClockRanOut(s), true, null, Now);

        // Câu còn lại trong lượt: một power/lượt đã dùng nên không chọn thêm được
        // (không phải vì "đã chọn ở câu này" — quyền lượt đã hết).
        Assert.True(s.PendingPicks.Count > 0);
        Assert.Equal("POWER_UNAVAILABLE", CodeOf(() =>
            VeDichTurn.DeclarePower(s, a, PowerKind.STAR)));
        Assert.Empty(s.Players.First(p => p.Id == a).Powers.Available);
    }

    [Fact]
    public void Staged_AdvanceTurnLiftsTheCap()
    {
        var (state, a) = RiengOpen();
        var s = VeDichTurn.OpenPhase2Question(
            VeDichTurn.DeclarePower(state, a, PowerKind.STAR), "40-1");
        s = Resolve(ClockRanOut(s), true, null, Now);
        s = VeDichTurn.AdvanceTurn(s);
        Assert.Equal(false, s.Players.First(p => p.Id == a).Powers.UsedThisTurn);
        Assert.Null(s.Players.First(p => p.Id == a).Powers.Staged);

        // The console designates the seat again: the turn's power is armed anew.
        var next = s.Players.First(p => p.Id == a).Id;
        s = VeDichTurn.PickPhase2(Designate(s, next), next,
            s.Remaining.Take(3).Select(q => q.Id).ToList());
        Assert.Equal("NO_ERROR", CodeOf(() =>
            VeDichTurn.DeclarePower(s, next, PowerKind.STAR)));
    }
}
