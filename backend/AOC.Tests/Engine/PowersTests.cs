using AOC.Domain.Contracts;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Engine;

public class PowersTests
{
    private static string CodeOf(Action fn)
    {
        try
        {
            fn();
        }
        catch (RuleError e)
        {
            return e.Code;
        }
        return "NO_ERROR";
    }

    [Fact]
    public void FreshSetHoldsTheTurnsPower()
    {
        var powers = PowerSet.Fresh();

        Assert.Equal([PowerKind.STAR], powers.Available);
        Assert.False(powers.UsedThisTurn);
        Assert.Null(powers.Staged);
    }

    [Fact]
    public void StagingRecordsThePower()
    {
        var staged = PowerSet.Fresh().Stage(PowerKind.STAR);

        Assert.True(staged.UsedThisTurn);
        Assert.Equal(PowerKind.STAR, staged.Staged!.Power);
    }

    [Fact]
    public void OnePowerPerTurn()
    {
        var staged = PowerSet.Fresh().Stage(PowerKind.STAR);

        Assert.Equal("ONE_POWER_PER_TURN",
            CodeOf(() => staged.Stage(PowerKind.STAR)));
    }

    [Fact]
    public void ASpentPowerIsGoneForTheTurn()
    {
        var spent = PowerSet.Fresh().Spend(PowerKind.STAR);

        Assert.Empty(spent.Available);
        Assert.Equal("POWER_UNAVAILABLE", CodeOf(() => spent.Spend(PowerKind.STAR)));
        Assert.Equal("POWER_UNAVAILABLE", CodeOf(() => spent.Stage(PowerKind.STAR)));
    }

    [Fact]
    public void SpendingDoesNotRefundTheTurn()
    {
        var staged = PowerSet.Fresh().Stage(PowerKind.STAR);
        var spent = staged.Spend(PowerKind.STAR);

        Assert.True(spent.UsedThisTurn);
        Assert.Empty(spent.Available);
    }

    [Fact]
    public void ClearTurnPreparesTheNextQuestion()
    {
        var next = PowerSet.Fresh().Stage(PowerKind.STAR).ClearTurn();

        Assert.False(next.UsedThisTurn);
        Assert.Null(next.Staged);
        Assert.Equal([PowerKind.STAR], next.Available);
    }

    [Fact]
    public void ANextTurnReArmsThePower()
    {
        var spent = PowerSet.Fresh().Stage(PowerKind.STAR)
            .Spend(PowerKind.STAR).ClearTurn();
        Assert.Empty(spent.Available);

        var next = spent.ResetForTurn();

        Assert.Equal([PowerKind.STAR], next.Available);
        Assert.False(next.UsedThisTurn);
        Assert.Null(next.Staged);
    }

    [Fact]
    public void UnstagingHandsTheTurnPowerBack()
    {
        var staged = PowerSet.Fresh().Stage(PowerKind.STAR);

        var back = staged.Unstage();

        Assert.Null(back.Staged);
        Assert.False(back.UsedThisTurn);
        Assert.Equal([PowerKind.STAR], back.Available);
        Assert.Equal(PowerKind.STAR, back.Stage(PowerKind.STAR).Staged!.Power);
    }
}
