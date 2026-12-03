using System;
using System.Collections.Generic;
using System.Linq;
using NbOncare.Oncare.ViewModels;

// Ported from Oncare.Business CsvInvoiceImportBase.
// The original uses ExcelDataReader for generic CSV LoadFile; the EDI 810 family
// overrides LoadFile/Setup/DetectSeparator entirely (string split on segment/field
// separators), so the base LoadFile here is a plain delimited split used only as a
// fallback. EDI parsing accuracy is unaffected.
namespace NbOncare.Oncare.InvoiceImport
{
    public abstract class CsvInvoiceImportBase : InvoiceImportBase
    {
        public bool IgnoreFirstLine { get; set; }
        public string[] Separator { get; set; }
        public string[] LineSeparator { get; set; }

        protected string SeparatorSearchString;
        protected string[] DefaultSeparator;
        protected string[] DefaultLineSeparator;
        protected int ExpectedFieldCount;
        protected List<string[]> SplittedFileLines;

        public abstract void ParseLine(string[] line);

        protected override void Setup()
        {
            DefaultSeparator = new[] { "," };
            DefaultLineSeparator = new[] { Environment.NewLine };
        }

        public override List<InvoiceViewModel> ParseFile(string fileContent, int customerId, string[] separator)
        {
            Invoices = new List<InvoiceViewModel>();
            Separator = separator;
            CustomerId = customerId;
            Initialize(fileContent);

            foreach (var line in SplittedFileLines)
            {
                ValidateLine(line);
                ParseLine(line);
            }

            PostParsing();
            Validate();

            return Invoices;
        }

        protected void Initialize(string fileContent)
        {
            try
            {
                Setup();
                PopulateSeparators(fileContent);
                LoadFile(fileContent);
                RemoveFirstLine();
            }
            catch (Exception ex)
            {
                throw new Exception($"Failed initializing parser/file {this.GetType()}", ex);
            }
        }

        protected virtual void DetectSeparator(string fileContent) { }

        protected virtual void LoadFile(string fileContent)
        {
            // Fallback delimited split (EDI family overrides this).
            SplittedFileLines = fileContent
                .Split(LineSeparator, StringSplitOptions.RemoveEmptyEntries)
                .Select(l => l.Split(Separator, StringSplitOptions.None))
                .ToList();
        }

        protected virtual void PopulateSeparators(string fileContent)
        {
            if (Separator == null
                || Separator.All(s => string.IsNullOrWhiteSpace(s)))
            {
                Separator = DefaultSeparator;
                DetectSeparator(fileContent);
            }

            if (LineSeparator == null
                || LineSeparator.All(s => string.IsNullOrWhiteSpace(s)))
            {
                LineSeparator = DefaultLineSeparator;
            }
        }

        protected internal void ValidateLine(string[] line)
        {
            if (ExpectedFieldCount > 0
                && line.Length != ExpectedFieldCount)
            {
                throw new Exception($"Expected {ExpectedFieldCount} fields, but got {line.Length} ({string.Join(",", line)})");
            }
        }

        protected void RemoveFirstLine()
        {
            if (IgnoreFirstLine)
            {
                SplittedFileLines.RemoveAt(0);
            }
        }
    }
}
