using System.Xml.Linq;

namespace Engine.Runtime.Connectors;

/// <summary>Reads the content of a SOAP 1.1 / 1.2 Body (used for the SOAP destination's response).</summary>
public static class SoapBody
{
    public static string Of(string envelope)
    {
        var doc = XDocument.Parse(envelope);
        var body = doc.Root?.Elements().FirstOrDefault(e => e.Name.LocalName == "Body") ?? throw new System.Xml.XmlException("There is no SOAP Body.");
        var first = body.Elements().FirstOrDefault();
        return first is null ? "" : first.ToString(SaveOptions.DisableFormatting);
    }
}
