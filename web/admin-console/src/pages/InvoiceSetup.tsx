import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type InvoiceRuleInfo } from '../api'
import { toast } from '../components/Toast'
import { ErrorText, Field, PageHead, useAsync } from '../ui'

/*
 * Invoice setup: lets support staff connect a new vendor's invoices to OnCare without knowing EDI.
 * 1. upload one of the vendor's invoices, 2. see which OnCare rule reads it in balance (and why the others do not),
 * 3. create a channel that reads the vendor's files with that rule and sends OnCare invoices on.
 */

interface RuleOutcome { key: string; title: string; works: boolean; recommended: boolean; verdict: string; difference: number }
interface DocLine { itemId: string; itemName: string; quantity: string; unitPrice: string; amount: string }
interface DocView { invoiceNumber: string; vendor: string; facility: string; poNumber: string; date: string; kind: string; lines: DocLine[]; subtotal: string; tax: string; shipping: string; otherCharges: string; total: string }
interface ChargeView { level: string; kind: string; amount: number; description: string; countsInTotal: boolean; why: string }
interface InvoiceCheck {
  invoiceNumber: string; facility: string; works: boolean; verdict: string; whatToDo: string; recommendedRule: string; recommendedTitle: string
  rules: RuleOutcome[]; vendorSent: DocView | null; oncareStores: DocView | null; differences: string[]; charges: ChargeView[]; technicalNotes: string[]; rootCause: string
}
interface CheckResult { format: string; formatLabel: string; invoiceCount: number; summary: string; recommendedRule: string; recommendedTitle: string; invoices: InvoiceCheck[]; problems: string[] }
interface RunOutcome { rule: string; ruleTitle: string; invoiceCount: number; balanced: number; allBalanced: boolean; problems: string[] }

/** A small balanced EDI 810 so people can see how the page works before they have a vendor file. */
const EXAMPLE = [
  'ISA*00*          *00*          *ZZ*VENDOR         *ZZ*ONCARE         *260101*1200*U*00401*000000001*0*P*>',
  'GS*IN*VENDOR*ONCARE*20260101*1200*1*X*004010',
  'ST*810*0001',
  'BIG*20260115*INV-1001*20260110*PO-5001***DI',
  'N1*ST*SUNRISE CARE CENTER*92*ACC100',
  'IT1*1*2*BX*25.00**VP*GLV-100',
  'PID*F****Nitrile gloves, medium',
  'IT1*2*1*CS*50.00**VP*WIP-200',
  'PID*F****Disinfecting wipes',
  'SAC*C*D240***750',
  'TXI*ST*8.25',
  'TDS*11575',
  'CTT*2',
  'SE*13*0001',
  'GE*1*1',
  'IEA*1*000000001',
].join('~\n') + '~'

type Step = 1 | 2 | 3

export function InvoiceSetup() {
  const nav = useNavigate()
  const rules = useAsync(() => api<InvoiceRuleInfo[]>('/api/invoice-rules'), [])
  const [step, setStep] = useState<Step>(1)
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [check, setCheck] = useState<CheckResult | null>(null)
  const [rule, setRule] = useState('')
  const [trial, setTrial] = useState<RunOutcome | null>(null)

  async function runCheck() {
    setBusy(true); setError(null); setCheck(null); setTrial(null)
    try {
      const r = await api<CheckResult>('/api/invoice-rules/check', { body: { text, fileName: fileName || 'invoice', customerId: Number(customerId) || 0 } })
      setCheck(r); setRule(r.recommendedRule); setStep(2)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  async function tryRule(key: string) {
    setRule(key); setTrial(null)
    if (!check || key === check.recommendedRule) return
    try { setTrial(await api<RunOutcome>('/api/invoice-rules/run', { body: { text, rule: key, customerId: Number(customerId) || 0 } })) }
    catch (e) { setError((e as Error).message) }
  }
  function upload(f?: File) {
    if (!f) return
    setFileName(f.name)
    const r = new FileReader()
    r.onload = () => setText(String(r.result ?? ''))
    r.readAsText(f)
  }

  const familyRules = useMemo(() => {
    const fam = check?.format === 'cxml' ? 'cXML' : check?.format === 'edi810' ? 'EDI 810' : 'Flat file'
    return (rules.data ?? []).filter(r => r.family === fam)
  }, [rules.data, check])
  const chosen = rules.data?.find(r => r.key === rule)

  return (
    <>
      <PageHead title="Invoice setup" />
      <div className="wizard-steps" role="list">
        {(['The vendor\'s invoice', 'Which rule fits', 'Automatic flow'] as const).map((l, i) => (
          <button key={l} role="listitem" className={`wstep ${step === i + 1 ? 'on' : ''} ${step > i + 1 ? 'done' : ''}`} disabled={i + 1 > step || (i > 0 && !check)}
            onClick={() => setStep((i + 1) as Step)}><span className="wnum">{step > i + 1 ? '✓' : i + 1}</span>{l}</button>
        ))}
      </div>
      <ErrorText error={error} />

      {step === 1 && (
        <div className="card stack" data-testid="invoice-step1">
          <p className="muted">Upload one invoice file the vendor sent (EDI 810, cXML or the vendor&apos;s own CSV/text file). Nothing is saved yet: the file is only checked against OnCare&apos;s invoice rules.</p>
          <div className="row wrap">
            <input type="file" aria-label="Invoice file" onChange={e => upload(e.target.files?.[0])} />
            <button className="sm" onClick={() => { setText(EXAMPLE); setFileName('example-810.edi') }}>Use an example invoice</button>
          </div>
          <Field label="Or paste the file" help={fileName ? `File: ${fileName}` : null}>
            <textarea className="code" rows={10} value={text} onChange={e => setText(e.target.value)} spellCheck={false} aria-label="Invoice text" />
          </Field>
          <div className="grid2">
            <Field label="OnCare customer ID (optional)" help="Only needed for rules that match facilities by customer."><input type="number" min={0} value={customerId} onChange={e => setCustomerId(e.target.value)} /></Field>
          </div>
          <div className="row"><button className="primary" disabled={!text.trim() || busy} onClick={runCheck}>{busy ? 'Checking…' : 'Check the invoice'}</button></div>
        </div>
      )}

      {step === 2 && check && (
        <div className="stack" data-testid="invoice-step2">
          <div className={`verdict ${check.invoices.length > 0 && check.invoices.every(i => i.works) ? 'ok' : 'warn'}`} role="status">
            <strong>{check.formatLabel}</strong> <span>{check.summary}</span>
          </div>
          {check.problems.length > 0 && <ul className="small bad-text">{check.problems.map(p => <li key={p}>{p}</li>)}</ul>}
          {check.invoiceCount > 0 && (
            <div className="card stack">
              <Field label="Rule to use for this vendor" help={chosen ? `${chosen.whatItDoes} ${chosen.whenToUse}` : null}>
                <select value={rule} onChange={e => tryRule(e.target.value)} aria-label="Rule to use">
                  {familyRules.map(r => <option key={r.key} value={r.key}>{r.title}{r.key === check.recommendedRule ? ' (recommended)' : ''}</option>)}
                </select>
              </Field>
              {trial && (
                <div className={`verdict ${trial.allBalanced ? 'ok' : 'warn'}`} data-testid="trial">
                  <strong>{trial.ruleTitle}</strong> <span>{trial.invoiceCount === 0 ? 'cannot read this file.' : `${trial.balanced} of ${trial.invoiceCount} invoice(s) balance.`}</span>
                  {trial.problems.length > 0 && <ul className="small">{trial.problems.slice(0, 5).map(p => <li key={p}>{p}</li>)}</ul>}
                </div>
              )}
              <div className="row"><button className="primary" disabled={!rule} onClick={() => setStep(3)}>Use this rule</button>
                <button onClick={() => setStep(1)}>Check another file</button></div>
            </div>
          )}
          {check.invoices.map((inv, i) => <InvoiceCard key={i} inv={inv} />)}
        </div>
      )}

      {step === 3 && check && <FlowSetup rule={rule} ruleTitle={chosen?.title ?? rule} customerId={Number(customerId) || 0} format={check.format}
        vendorGuess={check.invoices[0]?.vendorSent?.vendor || ''} onCreated={id => nav(`/channels/${id}`)} />}
    </>
  )
}

function InvoiceCard({ inv }: { inv: InvoiceCheck }) {
  const diffLabels = new Set(inv.differences.map(d => d.split(':')[0]))
  return (
    <div className="card stack invoice-card" data-testid="invoice-card">
      <div className="row between">
        <h3 style={{ margin: 0 }}>Invoice {inv.invoiceNumber || '(no number)'} {inv.facility && <span className="muted small">· {inv.facility}</span>}</h3>
        <span className={`pill ${inv.works ? 'good' : 'bad'}`}>{inv.works ? 'Balances' : 'Needs attention'}</span>
      </div>
      <p style={{ margin: 0 }}>{inv.verdict}</p>
      <p className="small" style={{ margin: 0 }}><strong>What to do:</strong> {inv.whatToDo}</p>
      {(inv.vendorSent || inv.oncareStores) && (
        <div className="grid2">
          {inv.vendorSent && <Doc d={inv.vendorSent} title="What the vendor sent" diff={diffLabels} />}
          {inv.oncareStores && <Doc d={inv.oncareStores} title="What OnCare stores" diff={diffLabels} />}
        </div>
      )}
      {inv.differences.length > 0 && <div className="small"><strong>Differences</strong><ul>{inv.differences.map(d => <li key={d}>{d}</li>)}</ul></div>}
      {inv.charges.length > 0 && (
        <details>
          <summary>Charges and how they count ({inv.charges.length})</summary>
          <table className="dense">
            <thead><tr><th>Charge</th><th>Where</th><th className="num">Amount</th><th>Counts in total</th><th>Why</th></tr></thead>
            <tbody>{inv.charges.map((c, i) => <tr key={i}><td>{c.kind}{c.description ? ` · ${c.description}` : ''}</td><td>{c.level}</td><td className="num">{c.amount.toFixed(2)}</td><td>{c.countsInTotal ? 'Yes' : 'No'}</td><td className="small">{c.why}</td></tr>)}</tbody>
          </table>
        </details>
      )}
      <details>
        <summary>All rules tried ({inv.rules.length})</summary>
        <table className="dense">
          <thead><tr><th>Rule</th><th>Result</th></tr></thead>
          <tbody>{inv.rules.map(r => <tr key={r.key} className={r.recommended ? 'rec' : ''}><td>{r.title}{r.recommended && <span className="pill good sm">recommended</span>}</td><td className={r.works ? '' : 'bad-text'}>{r.verdict}</td></tr>)}</tbody>
        </table>
      </details>
      {inv.technicalNotes.length > 0 && (
        <details>
          <summary>Details for the integration team</summary>
          {inv.rootCause && <p className="small"><strong>Root cause:</strong> {inv.rootCause}</p>}
          <ul className="small">{inv.technicalNotes.map(n => <li key={n}>{n}</li>)}</ul>
        </details>
      )}
    </div>
  )
}

function Doc({ d, title, diff }: { d: DocView; title: string; diff: Set<string> }) {
  const cls = (label: string) => (diff.has(label) ? 'diff' : '')
  return (
    <div className="invoice-doc">
      <div className="row between"><strong>{title}</strong><span className="muted small">{d.kind}</span></div>
      <div className="small doc-head">
        <span>Invoice <b>{d.invoiceNumber}</b></span><span>PO {d.poNumber || '-'}</span><span>{d.date}</span>
        {d.facility && <span>{d.facility}</span>}
      </div>
      <table className="dense">
        <thead><tr><th>Item</th><th>Description</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr></thead>
        <tbody>{d.lines.map((l, i) => <tr key={i}><td className="mono small">{l.itemId}</td><td className="small">{l.itemName}</td><td className="num">{l.quantity}</td><td className="num">{l.unitPrice}</td><td className="num">{l.amount}</td></tr>)}</tbody>
      </table>
      <dl className="doc-totals">
        <dt>Lines</dt><dd className={cls('Subtotal')}>{d.subtotal}</dd>
        <dt>Tax</dt><dd className={cls('Tax')}>{d.tax}</dd>
        <dt>Freight</dt><dd className={cls('Shipping')}>{d.shipping}</dd>
        <dt>Other charges</dt><dd className={cls('Other charges')}>{d.otherCharges}</dd>
        <dt><b>Total</b></dt><dd className={cls('Total')}><b>{d.total}</b></dd>
      </dl>
    </div>
  )
}

/** Step 3: a few plain questions become a channel (created stopped, so it can be checked before it runs). */
function FlowSetup({ rule, ruleTitle, customerId, format, vendorGuess, onCreated }: { rule: string; ruleTitle: string; customerId: number; format: string; vendorGuess: string; onCreated: (id: string) => void }) {
  const [vendor, setVendor] = useState(vendorGuess)
  const [cust, setCust] = useState(customerId ? String(customerId) : '')
  const [inbound, setInbound] = useState<'file' | 'sftp' | 'http'>('sftp')
  const [inn, setInn] = useState<Record<string, string>>({ directory: 'invoices/in', host: '', port: '22', username: '', password: '', remoteDirectory: '/outbound' })
  const [outbound, setOutbound] = useState<'file' | 'http'>('file')
  const [out, setOut] = useState<Record<string, string>>({ directory: 'invoices/oncare', url: '', token: '' })
  const [whenBad, setWhenBad] = useState<'error' | 'flag'>('error')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const pattern = format === 'cxml' ? '*.xml' : format === 'edi810' ? '*' : '*'
  const name = `Invoices - ${vendor.trim() || 'vendor'}`

  async function create() {
    setError(null)
    if (!vendor.trim()) { setError('Enter the vendor name.'); return }
    if (inbound === 'sftp' && (!inn.host || !inn.username)) { setError('Enter the SFTP server and user name.'); return }
    if (outbound === 'http' && !/^https?:\/\//.test(out.url)) { setError('Enter the web address OnCare invoices are sent to (starts with https://).'); return }
    const source = inbound === 'file'
      ? { type: 'file', settings: { directory: inn.directory, pattern, pollSeconds: '30' } }
      : inbound === 'sftp'
        ? { type: 'sftp', settings: { host: inn.host, port: inn.port, username: inn.username, password: inn.password, remoteDirectory: inn.remoteDirectory, pattern, pollSeconds: '300' } }
        : { type: 'http', settings: { apiKey: crypto.randomUUID().replace(/-/g, '') } }
    const dest = outbound === 'file'
      ? { name: 'OnCare invoices', type: 'file', settings: { directory: out.directory, fileName: '{{source.filename}}.json' } }
      : { name: 'OnCare invoices', type: 'http', settings: { url: out.url, method: 'POST', contentType: 'application/json', authType: out.token ? 'bearer' : 'none', token: out.token } }
    setBusy(true)
    try {
      const r = await api<{ id: string }>('/api/channels', {
        body: {
          name, description: `${vendor.trim()} invoices read with "${ruleTitle}" and sent to OnCare.`,
          config: {
            source, destinations: [dest], maxRetries: 5, retryBackoffSeconds: 30,
            invoiceRule: { enabled: true, rule, customerId: Number(cust) || 0, vendorName: vendor.trim(), allowedVariance: 0.01, whenNotBalanced: whenBad },
          },
        },
      })
      toast.success('Channel created. Test the connections, then start it.')
      onCreated(r.id)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const setI = (k: string, v: string) => setInn(x => ({ ...x, [k]: v }))
  const setO = (k: string, v: string) => setOut(x => ({ ...x, [k]: v }))
  return (
    <div className="card stack" data-testid="invoice-step3">
      <p className="muted">Rule: <strong>{ruleTitle}</strong>. Answer a few questions and a channel is created. It starts stopped, so you can test the connections first.</p>
      <ErrorText error={error} />
      <div className="grid2">
        <Field label="Vendor name *"><input value={vendor} onChange={e => setVendor(e.target.value)} aria-label="Vendor name" /></Field>
        <Field label="OnCare customer ID"><input type="number" min={0} value={cust} onChange={e => setCust(e.target.value)} /></Field>
      </div>
      <h4>Where do the vendor&apos;s invoices arrive?</h4>
      <div className="choice-row">
        {([['sftp', 'SFTP server'], ['file', 'A folder'], ['http', 'The vendor uploads them to us']] as const).map(([k, l]) =>
          <label key={k} className={`choice ${inbound === k ? 'on' : ''}`}><input type="radio" name="inbound" checked={inbound === k} onChange={() => setInbound(k)} /> {l}</label>)}
      </div>
      {inbound === 'sftp' && <div className="grid2">
        <Field label="Server *"><input value={inn.host} onChange={e => setI('host', e.target.value)} placeholder="sftp.vendor.com" aria-label="SFTP server" /></Field>
        <Field label="Port"><input value={inn.port} onChange={e => setI('port', e.target.value)} /></Field>
        <Field label="User name *"><input value={inn.username} onChange={e => setI('username', e.target.value)} aria-label="SFTP user" /></Field>
        <Field label="Password"><input type="password" value={inn.password} onChange={e => setI('password', e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Folder on the server"><input value={inn.remoteDirectory} onChange={e => setI('remoteDirectory', e.target.value)} /></Field>
      </div>}
      {inbound === 'file' && <Field label="Folder" help="Inside your company's data folder."><input value={inn.directory} onChange={e => setI('directory', e.target.value)} aria-label="Inbound folder" /></Field>}
      {inbound === 'http' && <p className="small muted">The vendor posts each invoice to this server. The address and key are shown on the channel after it is created.</p>}
      <h4>Where should the OnCare invoices go?</h4>
      <div className="choice-row">
        {([['file', 'A folder'], ['http', 'OnCare web service (API)']] as const).map(([k, l]) =>
          <label key={k} className={`choice ${outbound === k ? 'on' : ''}`}><input type="radio" name="outbound" checked={outbound === k} onChange={() => setOutbound(k)} /> {l}</label>)}
      </div>
      {outbound === 'file' && <Field label="Folder"><input value={out.directory} onChange={e => setO('directory', e.target.value)} aria-label="Outbound folder" /></Field>}
      {outbound === 'http' && <div className="grid2">
        <Field label="Web address *"><input value={out.url} onChange={e => setO('url', e.target.value)} placeholder="https://oncare.example.com/api/invoices" aria-label="OnCare address" /></Field>
        <Field label="Access token"><input type="password" value={out.token} onChange={e => setO('token', e.target.value)} autoComplete="new-password" /></Field>
      </div>}
      <h4>If an invoice does not balance</h4>
      <div className="choice-row">
        <label className={`choice ${whenBad === 'error' ? 'on' : ''}`}><input type="radio" name="bad" checked={whenBad === 'error'} onChange={() => setWhenBad('error')} /> Stop it and show the reason (recommended)</label>
        <label className={`choice ${whenBad === 'flag' ? 'on' : ''}`}><input type="radio" name="bad" checked={whenBad === 'flag'} onChange={() => setWhenBad('flag')} /> Send it on and mark it</label>
      </div>
      <div className="row"><button className="primary" disabled={busy} onClick={create}>{busy ? 'Creating…' : `Create channel "${name}"`}</button></div>
    </div>
  )
}
