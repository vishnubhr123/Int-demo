using Amazon.KeyManagementService;
using Amazon.KeyManagementService.Model;
using Engine.Runtime.Security;

namespace Engine.Tests;

/// <summary>Data keys wrapped by KMS, against LocalStack (infra/local: docker compose up -d localstack). Not real AWS KMS.</summary>
public class KmsTests
{
    [Fact]
    public async Task Kms_wraps_and_unwraps_data_keys_and_a_file_master_key_is_created_once()
    {
        var kms = new AmazonKeyManagementServiceClient(new Amazon.Runtime.BasicAWSCredentials("test", "test"),
            new AmazonKeyManagementServiceConfig { ServiceURL = "http://localhost:4566", AuthenticationRegion = "us-east-1" });
        string keyId;
        try { keyId = (await kms.CreateKeyAsync(new CreateKeyRequest { Description = "nexbridge test" })).KeyMetadata.KeyId; }
        catch (Exception ex) { Assert.Fail("LocalStack KMS is not running on localhost:4566 (cd infra/local; docker compose up -d localstack): " + ex.Message); return; }

        var w = new KmsKeyWrapper(new EncryptionOptions { KmsKeyId = keyId, KmsEndpoint = "http://localhost:4566" });
        var dataKey = System.Security.Cryptography.RandomNumberGenerator.GetBytes(32);
        var wrapped = await w.WrapAsync(dataKey, CancellationToken.None);
        Assert.DoesNotContain(Convert.ToBase64String(dataKey), wrapped);
        Assert.Equal(dataKey, await w.UnwrapAsync(wrapped, CancellationToken.None));
        Assert.StartsWith("kms:", w.Name);

        var file = Path.Combine(Path.GetTempPath(), $"nb-master-{Guid.NewGuid():N}.key");
        try
        {
            var a = new FileKeyWrapper(file);
            var wa = await a.WrapAsync(dataKey, CancellationToken.None);
            Assert.Equal(dataKey, await new FileKeyWrapper(file).UnwrapAsync(wa, CancellationToken.None));   // the same file, read again
            File.WriteAllText(file, Convert.ToBase64String(new byte[32]));
            await Assert.ThrowsAnyAsync<System.Security.Cryptography.CryptographicException>(() => new FileKeyWrapper(file).UnwrapAsync(wa, CancellationToken.None));
        }
        finally { File.Delete(file); }
    }
}
