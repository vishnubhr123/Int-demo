---
steering-version: 1.0.0
inclusion: fileMatch
fileMatchPattern: "*Test*.cs,*.test.tsx,*.spec.ts"
---

# Testing Standards — Leveraged Platform (LP)

For company-wide testing process (BrowserStack, E2E, coverage requirements), see `qa-quality-engineering.md`.

## Testing Layers

| Layer | Project | Framework | Mocking |
|-------|---------|-----------|---------|
| Unit tests (shared plumbing) | `LP.Services.Plumbing.Tests` | NUnit | None (pure logic) |
| Integration tests (controllers) | `APIntegTests` | xUnit | Moq |

## Unit Tests — NUnit

### Structure
- One test class per production class being tested
- Test class decorated with `[TestFixture]`
- Each test method decorated with `[Test]`
- Test project mirrors the source project's namespace structure

### AAA Pattern (Mandatory)
Every test must have explicit Arrange / Act / Assert comment blocks:

```csharp
[TestFixture]
public class EmailTemplateRendererTests
{
    [Test]
    public void Render_ShouldReplaceTokensInSubject()
    {
        // Arrange
        var subject = "Hello [Name]";
        var bindings = new List<EmailBinding>
        {
            new EmailBinding { BindingName = "Name", BindingValue = "Sam" }
        };

        // Act
        var result = EmailTemplateRenderer.Render(subject, "Welcome", bindings);

        // Assert
        Assert.That(result.Subject, Is.EqualTo("Hello Sam"));
    }
}
```

### Naming Convention
```
MethodName_ShouldDoSomething()
MethodName_ShouldDoSomething_WhenCondition()
```

### Assertions
Use NUnit fluent syntax (`Assert.That`) — not the classic `Assert.AreEqual`:
```csharp
// ✅ Correct
Assert.That(result.Subject, Is.EqualTo("Hello Sam"));
Assert.That(result.IsSuccess, Is.True);
Assert.That(list, Has.Count.EqualTo(3));

// ❌ Avoid
Assert.AreEqual("Hello Sam", result.Subject);
Assert.IsTrue(result.IsSuccess);
```

## Integration Tests — xUnit + Moq

### Structure
- Test class per controller
- `[Fact]` for non-parameterized tests
- `[Theory]` + `[InlineData]` for parameterized tests
- Factory helper method to construct the controller with mocked dependencies

### Controller Factory Pattern
```csharp
private static APIntegrationController CreateControllerWithMediator(
    Mock<ISender> mediatorMock)
{
    var serviceProviderMock = new Mock<IServiceProvider>();
    var loggerMock = new Mock<ILogger<APIntegrationController>>();

    serviceProviderMock
        .Setup(sp => sp.GetService(typeof(ISender)))
        .Returns(mediatorMock.Object);

    return new APIntegrationController(
        serviceProviderMock.Object,
        loggerMock.Object,
        configMock.Object);
}
```

### Naming Convention
```
MethodName_ReturnsResult_When_Condition
MethodName_ThrowsException_When_Condition
```

### Integration Test Pattern
```csharp
[Fact]
public async Task Get_ReturnsResult_When_TotalCountGreaterThanZero()
{
    // Arrange
    var mediatorMock = new Mock<ISender>();
    mediatorMock
        .Setup(m => m.Send(It.IsAny<GetAPIntegrationQuery>(), default))
        .ReturnsAsync(new GetAPIntegrationQueryResponse { TotalCount = 5, Items = fakeData });

    var controller = CreateControllerWithMediator(mediatorMock);

    // Act
    var result = await controller.Get(new GetAPIntegrationQuery());

    // Assert
    Assert.NotNull(result);
    Assert.Equal(5, result.TotalCount);
}
```

## What to Test

### Unit Tests (must cover)
- All MediatR handler business logic
- All FluentValidation validators — both passing and failing cases
- All domain entity methods
- All utility/helper methods in `Plumbing`
- Edge cases: null inputs, empty collections, boundary values

### Integration Tests (must cover)
- Every controller action — happy path + at least one error path
- Mediator is called with the correct request object
- Response envelope is correctly formed
- Auth attributes behave correctly (`[AllowAnonymous]` vs `[AuthorizePage()]`)

### What NOT to Test
- EF Core query behavior (covered by EF integration suite separately)
- Third-party library internals (MediatR dispatch, Autofac DI)
- Trivial auto-properties with no logic

## Mocking Guidelines (Moq)

```csharp
// Setup with exact match
mock.Setup(m => m.Send(It.Is<LoginQuery>(q => q.UserName == "admin"), default))
    .ReturnsAsync(successResponse);

// Setup for any input of a type
mock.Setup(m => m.Send(It.IsAny<LoginQuery>(), default))
    .ReturnsAsync(successResponse);

// Verify a call was made
mock.Verify(m => m.Send(It.IsAny<LoginQuery>(), default), Times.Once);

// Simulate exception
mock.Setup(m => m.Send(It.IsAny<LoginQuery>(), default))
    .ThrowsAsync(new UnauthorizedAccessException());
```

## CI Gate

All tests run in the Azure Pipelines CI build (GitHub Actions migration planned):
- PR merge is blocked if any test fails
- Code coverage threshold is enforced
- Tests must pass in both Debug and Release configurations

## Service-Level Unit Test Rules

- Test each service method: happy path + error paths
- Mock dependencies via interfaces
- Verify HTTP status codes: 201 (create), 200 (get/update/list), 204 (delete), 400/403/404/409/422 (errors)
- Verify audit fields are set correctly (CreatedUserId, ModifiedOn, etc.)

## Property-Based Tests (FsCheck)

- Library: `FsCheck` + `FsCheck.Xunit`
- Minimum 100 iterations per property
- Tag each test: `// Feature: {feature-name}, Property {N}: {title}`
- Each correctness property = one property-based test
- Generate random inputs, verify universal invariants hold

## Integration Tests (Testcontainers)

- Library: `Testcontainers.PostgreSql` — spins up real PostgreSQL per test run
- Image: `postgres:16`
- Apply DDL from `db-scripts/` before tests
- Test full CRUD lifecycle via actual DB operations
- Verify EF Core concurrency (xmin (PostgreSQL system column)) behavior

## Frontend Unit Tests

- Library: `@testing-library/react` + Jest
- Test component rendering, permission-based visibility, form validation
- Mock axios calls, verify correct API URLs and payloads

## Frontend Property-Based Tests (fast-check)

- Library: `fast-check`
- Test formatting, data display correctness, edge cases
- Tag each test: `// Feature: {feature-name}, Property {N}: {title}`

## Do / Don't

| Do | Don't |
|----|-------|
| Follow AAA with explicit comment blocks | Write tests without clear Arrange/Act/Assert structure |
| Use `Assert.That(..., Is.EqualTo(...))` | Use `Assert.AreEqual` or MSTest assertions |
| Name unit tests `Method_ShouldDo_WhenCondition` | Use vague names like `Test1` or `TestLogin` |
| Name integration tests `Method_Returns_When_Condition` | Mix naming conventions between projects |
| Mock only the direct dependency of the SUT | Mock transitive dependencies |
| Test both success and failure paths | Only test the happy path |
| Use `[Theory]` for parameterized cases | Duplicate near-identical tests |
