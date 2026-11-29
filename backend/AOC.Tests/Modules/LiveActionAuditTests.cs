using System.Text.RegularExpressions;
using AOC.Api.Modules.Live;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// Every live action must reach the match log: this walks every concrete
/// <see cref="LiveAction"/> subtype and asserts its Describe branch exists, so
/// adding an action without auditing it fails here instead of vanishing from
/// the journal in silence.
/// </summary>
public class LiveActionAuditTests
{
    [Fact]
    public void Every_live_action_reaches_the_journal()
    {
        var types = typeof(LiveAction).Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && t.IsSubclassOf(typeof(LiveAction)))
            .ToList();

        Assert.NotEmpty(types);
        foreach (var type in types)
        {
            var described = InstanceOf(type).Describe("khoi-dong");
            Assert.True(described is not null,
                $"{type.Name} has no Describe branch — every live action must reach the match log");
            // The name is what the journal panel translates: one outside snake_case
            // would silently fall back to its raw form on screen.
            Assert.Matches(new Regex("^[a-z][a-z0-9_]*$"), described.Value.Action);
            Assert.NotNull(described.Value.Details);
        }
    }

    private static LiveAction InstanceOf(Type type)
    {
        var ctor = type.GetConstructors().Single();
        var args = ctor.GetParameters()
            .Select(p => DefaultFor(p.ParameterType))
            .ToArray();
        return (LiveAction)ctor.Invoke(args);
    }

    /// <summary>A stand-in per parameter type: empty lists and empty strings are
    /// enough for Describe to build its details without reading real state.</summary>
    private static object? DefaultFor(Type type)
    {
        if (type == typeof(string)) return "";
        if (type.IsValueType) return Activator.CreateInstance(type);
        if (type.IsArray) return Array.CreateInstance(type.GetElementType()!, 0);
        if (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(List<>))
            return Activator.CreateInstance(type);
        throw new InvalidOperationException(
            $"{type} has no default stand-in — give the Describe test one");
    }
}
