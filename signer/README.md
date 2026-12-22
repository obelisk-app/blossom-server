# Obelisk Blossom signer

`nostr-wot-ui-2.0.1-obelisk.10.tgz` is the same package as the Obelisk staging
web client. Source:
[Fabricio333/nostr-wot-sdk, packages/ui, ui-v2.0.1-obelisk.10](https://github.com/Fabricio333/nostr-wot-sdk/tree/ui-v2.0.1-obelisk.10/packages/ui).
SHA-256: `5a8d19aabc9b841463fee8f13ac354d803d202f46f6f2e1c2159af3352868474`. The
archive includes its GPL-3.0-only license and notice. This separately loaded
signer module uses that license. Run `deno task build` at the project root and
ship the generated signer CSS and JavaScript with the landing client. All
generated assets are ignored by Git.

The fork supplies the modal, extension detection, Nostr Connect QR code and
bunker URI flow. Blossom only offers existing-account signers. It requests kind
24242 for transfers or kind 27235 for operator authentication. Each connection
enforces its kind, selected account and original event locally. Pairing state
stays in memory, restoration is off and close cancels the pending request. No
secret key import or account creation is offered here.
