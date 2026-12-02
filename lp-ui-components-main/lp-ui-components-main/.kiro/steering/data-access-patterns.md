---
steering-version: 1.0.0
inclusion: fileMatch
fileMatchPattern: "*.cs"
---

# Data Access Patterns — Leveraged Platform (LP)

## Two-Tool Strategy

| Tool | Use for | Never use for |
|------|---------|--------------|
| EF Core + LINQ | All writes, simple reads, relationship loading | Complex multi-join reports |
| EF Core `FromSqlRaw` | Stored procedure calls, complex reads | New queries — use LINQ first |

No raw Dapper in the codebase. Stored procedures are invoked via EF Core's `FromSqlRaw`.

## Repository Pattern

Interface in `*.Domain`, implementation in `*.Infra`:

```csharp
// Domain
public interface IUserRepo
{
    User? FetchLogin(string username, bool slim);
    Task<string> GenerateTokenAsync(int id);
}

// Infra
public class UserRepo : IUserRepo
{
    private readonly IUserDBContext _context;
    public UserRepo(IUserDBContext context) { _context = context; }

    public User? FetchLogin(string username, bool slim)
    {
        if (string.IsNullOrEmpty(username))
            throw new ArgumentNullException(nameof(username));
        var usr = _context.Users.Where(c => c.UserName == username && c.Status == 1).FirstOrDefault();
        if (usr != null && slim == false) LoadUserDetails(usr);
        return usr;
    }
}
```

Rules: thin repos (no business logic), guard null inputs, async for writes, `slim` flag for optional related data.

## DbContext Pattern

Interface in `*.Domain` exposes `IQueryable<T>` (not `DbSet`). Implementation in `*.Infra`:

```csharp
public class UserDBContext : DbContext, IUserDBContext
{
    public DbSet<User> Users { get; set; }
    IQueryable<User> IUserDBContext.Users => this.Users;

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        MapUser(modelBuilder);  // one Map* method per entity
    }

    private void MapUser(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>().ToTable("User");
        modelBuilder.Entity<User>().HasKey(x => x.Id);
        modelBuilder.Entity<User>().Property(c => c.Id).HasColumnName("ID");
    }
}
```

## Explicit Loading (not `.Include()`)

```csharp
// ✅ Correct
this.Entry(user).Reference(b => b.Customers).Load();
this.Entry(user).Collection(b => b.Pages).Load();

// ❌ Avoid
_context.Users.Include(u => u.Customers).ToList();
```

Explicit loading is called from dedicated `Load*` methods on the DbContext.


## Stored Procedure Calls (`FromSqlRaw`)

Result entity must be keyless, registered in `OnModelCreating`:

### PostgreSQL (current standard)
```csharp
// 1. Keyless result POCO
public class UserRoleResult { public int AccountingUserRole { get; set; } }

// 2. Register in OnModelCreating
modelBuilder.Entity<UserRoleResult>().HasNoKey();

// 3. Call via FromSqlRaw (PostgreSQL function syntax)
public int GetUserRole(int userId)
{
    var result = this.UserRoleResults
        .FromSqlRaw("SELECT * FROM accounting.get_user_role({0})", userId)
        .ToList();
    return result.FirstOrDefault()?.AccountingUserRole ?? 0;
}
```

### SQL Server (legacy services)
```csharp
// Same POCO and registration — only the SQL syntax differs
public int GetUserRole(int userId)
{
    var result = this.UserRoleResults
        .FromSqlRaw("EXEC [Accounting].[GetUserRole] @UserId = {0}", userId)
        .ToList();
    return result.FirstOrDefault()?.AccountingUserRole ?? 0;
}
```

Naming: PostgreSQL — `SELECT * FROM schema.function_name({0})`. SQL Server — `EXEC [SchemaName].[ProcedureName] @Param = {0}`.

## Primary Key Strategy

**All entities must use auto-incrementing integer primary keys (`int` / `serial` / `IDENTITY`). Do not use UUIDs / GUIDs as primary keys.**

| Do | Don't |
|----|-------|
| `public int Id { get; set; }` | `public Guid Id { get; set; }` |
| PostgreSQL: `GENERATED ALWAYS AS IDENTITY` or `serial` | `uuid_generate_v4()` as PK |
| SQL Server: `IDENTITY(1,1)` | `NEWID()` or `NEWSEQUENTIALID()` as PK |

Reasons:
- Integer PKs are smaller (4 bytes vs 16 bytes), faster to index, and faster to join
- Clustered index fragmentation is avoided (sequential inserts)
- Simpler debugging — `WHERE Id = 42` is easier than `WHERE Id = 'a1b2c3d4-...'`
- Consistent with existing LP codebase conventions

If an entity needs a public-facing identifier that hides internal IDs (e.g., for APIs), use a separate `string` or `Guid` column (not the PK) and index it.

## EF Core Model Mapping Rules

- One private `Map<Entity>(ModelBuilder)` method per entity
- Always explicitly map table name: `.ToTable("TableName")`
- Always explicitly map primary key: `.HasKey(x => x.Id)`
- Explicitly map column names when they differ: `.HasColumnName("ID")`
- Relationships: `.HasOne/HasMany.WithMany/WithOne.HasForeignKey`

## Migrations

EF Core migrations via `dotnet-ef` v10.0.1 (locked in `.config/dotnet-tools.json`):

```bash
dotnet ef migrations add <Name> --project LP.<Service>.Infra --startup-project LP.<Service>
dotnet ef database update --project LP.<Service>.Infra --startup-project LP.<Service>
```

Never edit migration files after they've been applied to any environment.

## WhoAmI Diagnostic

Every DbContext exposes `WhoAmI()` for connection diagnostics:
```csharp
public string WhoAmI() => this.Database.WhoAmI();
```

## Do / Don't

| Do | Don't |
|----|-------|
| Define repo interface in `*.Domain`, implement in `*.Infra` | Put repo interface in `*.Core` or `*.Infra` |
| Use explicit loading (`Entry().Load()`) in `Load*` methods | Use `.Include()` in LINQ queries |
| Use `FromSqlRaw` for stored procs | Use Dapper + `CommandType.StoredProcedure` |
| Register keyless result entities with `.HasNoKey()` | Give result POCOs a primary key |
| Map every column name explicitly when it differs | Rely on convention-based column naming |
