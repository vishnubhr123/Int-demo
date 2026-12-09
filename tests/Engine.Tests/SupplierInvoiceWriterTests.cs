using System.Net;

namespace Engine.Tests;

/// <summary>The supplier invoice writer transformer from Mirth, run unchanged in NexBridge: both files must match what Mirth wrote.</summary>
public partial class ApiIntegrationTests
{
    internal const string WriterScript = """
        try {
            var raw = String(connectorMessage.getRawData());
            var pos = raw.indexOf('ISA');
            if (pos < 0) return true;
            raw = raw.substring(pos).split('\r').join('').split('\n').join('');
            var E = raw.charAt(3);
            var T = raw.charAt(105);
            if (T === E || /[A-Za-z0-9 ]/.test(T)) {
                var gpos = raw.indexOf('GS' + E);
                if (gpos > 0) T = raw.charAt(gpos - 1);
            }
            var isa = raw.substring(0,105).split(E);
            var segs = raw.split(T);
            function t(v){ return String(v).replace(/\s+$/, ''); }
            function pad(v,x){ v=String(v); while(v.length<x) v+=' '; return v.substring(0,x); }
            var gs=null, stCtrl='NOCTRL', site='';
            for (var i=0;i<segs.length;i++){
                var p=segs[i].split(E);
                if(p[0]=='GS' && !gs) gs=p;
                if(p[0]=='ST') stCtrl=p[2]||'NOCTRL';
                if(p[0]=='N1' && p[1]=='ST'){ if(p[3]&&(p[3]=='91'||p[3]=='92')&&p[4]) site=p[4]; }
            }
            if(!gs) gs=['GS','','','NOCUST','','','0'];
            var fs = site || gs[3] || 'NOCUST';
            var safe = fs.split(':').join('-').split('/').join('-').split('\\').join('-');
            channelMap.put('outFile', safe + '_810_' + stCtrl + '.edi');
            var gs06  = t(gs[6]);
            var ctrl9 = ('000000000' + gs06.replace(/\D/g,'')).slice(-9);
            var invSegs = [];
            for (var k=0;k<segs.length;k++){
                if(segs[k]==='') continue;
                var f = segs[k].split(E);
                var tag = f[0].replace(/[^A-Za-z0-9]/g,'');
                if(tag==='ISA'){ f[0]='ISA'; f[13] = ctrl9; }
                else if(tag==='IEA'){ f[0]='IEA'; f[2] = ctrl9; }
                invSegs.push(f.join(E));
            }
            channelMap.put('outInvoice', invSegs.join(T + '\r\n') + T + '\r\n');
            var i05=t(isa[5]),i06=t(isa[6]),i07=t(isa[7]),i08=t(isa[8]);
            var gsFunc=t(gs[1]), gsCtrl=t(gs[6]);
            var base=(''+(new java.util.Date().getTime()%1000000));
            var c6=('000000'+base).slice(-6), c9=('000000000'+base).slice(-9), cN=base.replace(/^0+/,'')||base;
            var n=new java.util.Date();
            var d6=new java.text.SimpleDateFormat('yyMMdd').format(n);
            var d8=new java.text.SimpleDateFormat('yyyyMMdd').format(n);
            var t4=new java.text.SimpleDateFormat('HHmm').format(n);
            var A=['ISA','00',pad('',10),'00',pad('',10),i07,pad(i08,15),i05,pad(i06,15),d6,t4,'U','00401',c9,'0','P','>'].join(E);
            var G=['GS','FA',t(gs[3]),t(gs[2]),d8,t4,cN,'X','004010'].join(E);
            var body=['ST'+E+'997'+E+c6,'AK1'+E+gsFunc+E+gsCtrl,'AK2'+E+'810'+E+stCtrl,'AK5'+E+'A','AK9'+E+'A'+E+'1'+E+'1'+E+'1'];
            body.push('SE'+E+(body.length+1)+E+c6);
            var arr=[A,G].concat(body); arr.push('GE'+E+'1'+E+cN); arr.push('IEA'+E+'1'+E+c9);
            channelMap.put('ack997', arr.join(T)+T);
            channelMap.put('ackFile', safe + '_ACK_' + c9 + '.edi');
            return true;
        } catch(err){ logger.error('WRITER ERROR: '+err); return true; }
        """;

    internal const string InvoiceSource = "ISA*00*          *00*          *12*5550001234     *ZZ*DEMOBUYERID    *261117*0306*U*00401*123456789*0*P*>~GS*IN*5550001234*PSD*20261117*0306*35320*X*004010~ST*810*35320~BIG*20261116*B000001*20261116*PO0000001~N1*RE*Sample Supply Co~N3*100 Main St~N4*Springfield*IL*62701~N1*ST*Sunrise Care Center*91*100200:3~N3*200 Oak Ave~N4*Riverside*CA*92501*US~ITD*01*3*0*20261216*30*20261216*30~DTM*011*20261117~IT1**1*PD*16.50**VN*683/2~PID*F****Physician Order Pad~TXI**1.42~TDS*3791~SAC*C*G830***1999*******06***Shipping and handling~CTT*1~SE*17*35320~GE*1*35320~IEA*1*123456789~";

    [Fact]
    public async Task Supplier_writer_script_produces_the_same_invoice_and_997_as_mirth()
    {
        var t = await NewTenantAsync();
        var ch = await Post(t.Http, "/api/channels", new
        {
            name = UniqueName("supplier"), description = "",
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "supplier-in", ["pattern"] = "*", ["pollSeconds"] = "1" } },
                transformer = new { language = "mirth", code = WriterScript },
                destinations = new[]
                {
                    new { name = "Invoice", type = "file", settings = new Dictionary<string, string> { ["directory"] = "supplier-inv", ["fileName"] = "{{map.outFile}}", ["template"] = "{{map.outInvoice}}" } },
                    new { name = "Ack", type = "file", settings = new Dictionary<string, string> { ["directory"] = "supplier-ack", ["fileName"] = "{{map.ackFile}}", ["template"] = "{{map.ack997}}" } }
                }
            }
        }, HttpStatusCode.Created);
        var id = ch.GetProperty("id").GetGuid();
        // the Debug tab shows what each destination would write, before anything is sent
        var dbg = await Post(t.Http, $"/api/channels/{id}/debug", new { message = InvoiceSource, sourceMap = new Dictionary<string, string> { ["filename"] = "inv.edi" } });
        var dd = dbg.GetProperty("deliveries").EnumerateArray().ToDictionary(d => d.GetProperty("destination").GetString()!);
        Assert.Contains("*000035320*0*P*>~\r\nGS*IN*", dd["Invoice"].GetProperty("sent").GetString());
        Assert.StartsWith("ISA*00*          *00*          *ZZ*DEMOBUYERID", dd["Ack"].GetProperty("sent").GetString());
        Assert.Contains("AK1*IN*35320~AK2*810*35320~AK5*A~AK9*A*1*1*1~", dd["Ack"].GetProperty("sent").GetString());
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PostAsync($"/api/channels/{id}/deploy", null)).StatusCode);
        Directory.CreateDirectory(TenantPath(t.TenantId, "supplier-in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "supplier-in/inv.edi"), InvoiceSource);
        var inv = await Eventually(async () => { await Task.Yield(); var p = TenantPath(t.TenantId, "supplier-inv/100200-3_810_35320.edi"); return File.Exists(p) ? await File.ReadAllTextAsync(p) : null; });
        var ackPath = await Eventually(async () => { await Task.Yield(); var d = TenantPath(t.TenantId, "supplier-ack"); return Directory.Exists(d) ? Directory.GetFiles(d).FirstOrDefault() : null; });
        await t.Http.PostAsync($"/api/channels/{id}/undeploy", null);
        var ack = await File.ReadAllTextAsync(ackPath);
        File.WriteAllText(Path.Combine(Path.GetTempPath(), "nb-supplier-inv.txt"), inv);
        File.WriteAllText(Path.Combine(Path.GetTempPath(), "nb-supplier-ack.txt"), ack);

        // invoice: what Mirth wrote (ISA13 and IEA02 = GS06 padded to 9, one segment per line, CRLF)
        var expectedInvoice = string.Join("~\r\n", InvoiceSource.TrimEnd('~').Split('~')
            .Select(s => s.StartsWith("ISA*") ? s.Replace("*123456789*", "*000035320*") : s == "IEA*1*123456789" ? "IEA*1*000035320" : s)) + "~\r\n";
        Assert.Equal(expectedInvoice, inv);

        // 997: same layout as Mirth's; only the clock-based control number, date and time differ by design
        Assert.Matches(@"^ISA\*00\*          \*00\*          \*ZZ\*DEMOBUYERID    \*12\*5550001234     \*\d{6}\*\d{4}\*U\*00401\*(\d{9})\*0\*P\*>~GS\*FA\*PSD\*5550001234\*\d{8}\*\d{4}\*\d+\*X\*004010~ST\*997\*\d{6}~AK1\*IN\*35320~AK2\*810\*35320~AK5\*A~AK9\*A\*1\*1\*1~SE\*6\*\d{6}~GE\*1\*\d+~IEA\*1\*\d{9}~$", ack);
        Assert.StartsWith("100200-3_ACK_", Path.GetFileName(ackPath));
    }
}
