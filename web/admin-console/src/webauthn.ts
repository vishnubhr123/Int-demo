// WebAuthn helpers: the server sends options with base64url strings; the browser API wants ArrayBuffers, and back.
const fromB64 = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='))
  return Uint8Array.from(b, c => c.charCodeAt(0)).buffer
}
const toB64 = (b: ArrayBuffer | null | undefined) => b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : null

type Json = Record<string, unknown>
export const webauthnSupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential

export async function createCredential(options: Json): Promise<Json> {
  const o = options as { challenge: string; user: { id: string }; excludeCredentials?: { id: string; type: string }[] }
  const publicKey = {
    ...options, challenge: fromB64(o.challenge), user: { ...o.user, id: fromB64(o.user.id) },
    excludeCredentials: (o.excludeCredentials ?? []).map(c => ({ ...c, id: fromB64(c.id) })),
  } as unknown as PublicKeyCredentialCreationOptions
  const c = await navigator.credentials.create({ publicKey }) as PublicKeyCredential
  const r = c.response as AuthenticatorAttestationResponse
  return { id: c.id, rawId: toB64(c.rawId), type: c.type, clientExtensionResults: {}, response: { clientDataJSON: toB64(r.clientDataJSON), attestationObject: toB64(r.attestationObject) } }
}

export async function getAssertion(options: Json): Promise<Json> {
  const o = options as { challenge: string; allowCredentials?: { id: string; type: string }[] }
  const publicKey = { ...options, challenge: fromB64(o.challenge), allowCredentials: (o.allowCredentials ?? []).map(c => ({ ...c, id: fromB64(c.id) })) } as unknown as PublicKeyCredentialRequestOptions
  const c = await navigator.credentials.get({ publicKey }) as PublicKeyCredential
  const r = c.response as AuthenticatorAssertionResponse
  return { id: c.id, rawId: toB64(c.rawId), type: c.type, clientExtensionResults: {}, response: { authenticatorData: toB64(r.authenticatorData), clientDataJSON: toB64(r.clientDataJSON), signature: toB64(r.signature), userHandle: toB64(r.userHandle) } }
}
