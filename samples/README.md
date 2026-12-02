# X12 samples
Real-shaped samples supplied by the product owner (trimmed where noted).
- 810-STATE-*.edi: single line, `>` sub-element separator, `~` terminator, no newlines.
- 850-scionhealth-*.edi: one segment per line, `:` sub-element separator.
- 810-Borden-multi-ST-trimmed.edi: multiple ST/SE (invoices) inside one GS, negative quantities (credits), TDS total with implied 2 decimals.
Parser requirements these imply: read delimiters from the ISA (positions 3, 104, 105), tolerate CR/LF after the terminator, support multiple ST per GS and multiple GS per ISA, handle negative IT1 quantities.
Add your CSV and other samples under /samples/csv, /samples/hl7, /samples/json, /samples/dicom.
