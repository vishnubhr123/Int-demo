using System.Security;
using System.Xml.Linq;
namespace Engine.Api.Endpoints;

/// <summary>SOAP 1.1 / 1.2 envelopes for the Web Service Listener.</summary>
public static class Soap
{
    private static readonly XNamespace S11 = "http://schemas.xmlsoap.org/soap/envelope/";
    private static readonly XNamespace S12 = "http://www.w3.org/2003/05/soap-envelope";

    /// <summary>The first element inside the SOAP Body, which is the message the caller sent.</summary>
    public static string BodyOf(string envelope)
    {
        var doc = XDocument.Parse(envelope);
        var body = doc.Root?.Elements().FirstOrDefault(e => e.Name.LocalName == "Body" && (e.Name.Namespace == S11 || e.Name.Namespace == S12))
                   ?? throw new System.Xml.XmlException("There is no SOAP Body.");
        var first = body.Elements().FirstOrDefault() ?? throw new System.Xml.XmlException("The SOAP Body is empty.");
        // a single string parameter (as Mirth's acceptMessage(arg0)) carries the message as text
        if (first.Elements().Count() == 1 && first.Elements().First() is { HasElements: false } arg && arg.Name.LocalName == "arg0") return arg.Value;
        return first.ToString(SaveOptions.DisableFormatting);
    }

    public static string Response(Guid messageId, string status) =>
        $"""<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><nb:acceptMessageResponse xmlns:nb="urn:nexbridge"><return>{SecurityElement.Escape(status)}</return><messageId>{messageId}</messageId></nb:acceptMessageResponse></soap:Body></soap:Envelope>""";

    /// <summary>A response from a destination: sent as it is when it is already an envelope, otherwise put in a Body (XML) or a return element (text).</summary>
    public static string Wrap(string response)
    {
        var t = response.TrimStart();
        if (t.StartsWith("<?xml")) t = t[(t.IndexOf("?>") + 2)..].TrimStart();
        if (System.Text.RegularExpressions.Regex.IsMatch(t, @"^<\s*(\w+:)?Envelope\b")) return response;
        var inner = t.StartsWith('<') ? t : $"<nb:acceptMessageResponse xmlns:nb=\"urn:nexbridge\"><return>{SecurityElement.Escape(response)}</return></nb:acceptMessageResponse>";
        return $"""<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>{inner}</soap:Body></soap:Envelope>""";
    }

    public static string Fault(string code, string text) =>
        $"""<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><soap:Fault><faultcode>soap:{code}</faultcode><faultstring>{SecurityElement.Escape(text)}</faultstring></soap:Fault></soap:Body></soap:Envelope>""";

    public static string Wsdl(string url, string operation)
    {
        var op = SecurityElement.Escape(operation);
        var u = SecurityElement.Escape(url);
        return $"""
            <?xml version="1.0" encoding="UTF-8"?>
            <definitions name="NexBridge" targetNamespace="urn:nexbridge" xmlns="http://schemas.xmlsoap.org/wsdl/" xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/" xmlns:tns="urn:nexbridge" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
              <types><xsd:schema targetNamespace="urn:nexbridge" elementFormDefault="unqualified">
                <xsd:element name="{op}"><xsd:complexType><xsd:sequence><xsd:element name="arg0" type="xsd:string"/></xsd:sequence></xsd:complexType></xsd:element>
                <xsd:element name="{op}Response"><xsd:complexType><xsd:sequence><xsd:element name="return" type="xsd:string"/><xsd:element name="messageId" type="xsd:string"/></xsd:sequence></xsd:complexType></xsd:element>
              </xsd:schema></types>
              <message name="{op}Request"><part name="parameters" element="tns:{op}"/></message>
              <message name="{op}Response"><part name="parameters" element="tns:{op}Response"/></message>
              <portType name="NexBridgePort"><operation name="{op}"><input message="tns:{op}Request"/><output message="tns:{op}Response"/></operation></portType>
              <binding name="NexBridgeBinding" type="tns:NexBridgePort"><soap:binding style="document" transport="http://schemas.xmlsoap.org/soap/http"/>
                <operation name="{op}"><soap:operation soapAction="{op}"/><input><soap:body use="literal"/></input><output><soap:body use="literal"/></output></operation></binding>
              <service name="NexBridgeService"><port name="NexBridgePort" binding="tns:NexBridgeBinding"><soap:address location="{u}"/></port></service>
            </definitions>
            """;
    }
}
