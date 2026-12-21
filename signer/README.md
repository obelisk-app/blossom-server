# Obelisk Blossom signer

`nostr-wot-ui-2.0.1-obelisk.5.tgz` is the same package as the Obelisk web
client. Source:
[Fabricio333/nostr-wot-sdk, packages/ui, d9af6e9](https://github.com/Fabricio333/nostr-wot-sdk/tree/d9af6e9a2fc42d8597cbbedf656e06463178ce9b/packages/ui).
The archive includes its GPL-3.0-only license and notice. This separately loaded
signer module uses that license. Run `deno task build` at the project root and
ship the generated signer CSS and JavaScript with the landing client. All
generated assets are ignored by Git.

The fork supplies the modal, extension detection, Nostr Connect QR code and
bunker URI flow. Blossom only offers existing-account signers. It requests kind
24242 for transfers or kind 27235 for operator authentication. Pairing state
stays in memory, restoration is off and close cancels the pending request. No
secret key import or account creation is offered here.
