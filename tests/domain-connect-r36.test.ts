/**
 * ===========================================================================
 *  ROUND 36: CONNECTING A DOMAIN, SIMPLER
 * ===========================================================================
 *   D1  The provider is read from the domain's nameservers (the verify
 *       route's `dnsHost`), and both Domains screens open on that provider's
 *       steps until one is picked. Records go where the nameservers point,
 *       so a Namecheap domain on Cloudflare is set up at Cloudflare.
 *   D2  Each A and CNAME record says which address it is for (@ is the
 *       domain itself, www its www), on both screens.
 *   D3  A domain waiting for its records is checked once as the page opens
 *       and then on the slowing pace (lib/ui/slowing-poll), so records turn
 *       Found without pressing Check DNS again. A quiet check updates each
 *       record's status and never puts a red box over the page by itself.
 *   D4  A check that did not pass says what kind: something else still on a
 *       record (waiting does not fix that), some records in, or none yet.
 *   D5  While a certificate is issued, the diagnostics count the address
 *       recommended for this project as ours: it used to be read as a
 *       "conflicting A record" when it was not one of the two fixed ones.
 */
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { isWaitingForDns, pendingMessage, registrarFromNameservers, type RecordCheck } from "@/lib/custom-domains/dns-help"
import { DnsSetup } from "@/components/domains/dns-setup"
import { DomainsPanel, type DomainItem } from "@/components/app/settings/domains-panel"
import { recordsFor } from "@/lib/custom-domains/hostname"
import { readCode } from "./_source"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail)?.slice(0, 500)}`}`)
  }
}

console.log("\nD1  the provider, from the nameservers")
{
  /* Nameservers as each provider hands them out (as `dig NS` prints them, some with the trailing dot). */
  const cases: [string[], string | null][] = [
    [["ns71.domaincontrol.com.", "ns72.domaincontrol.com."], "godaddy"],
    [["dns1.registrar-servers.com", "dns2.registrar-servers.com"], "namecheap"],
    [["ada.ns.cloudflare.com", "bob.ns.cloudflare.com"], "cloudflare"],
    [["ns-cloud-a1.googledomains.com"], "squarespace"],
    [["dns1.p01.nsone.net", "ns1.squarespacedns.com"], "squarespace"],
    [["curitiba.porkbun.com", "fortaleza.porkbun.com"], "porkbun"],
    [["ns1.dns-parking.com", "ns2.dns-parking.com"], "hostinger"],
    [["ns1045.ui-dns.com", "ns1110.ui-dns.de", "ns1052.ui-dns.org", "ns1092.ui-dns.biz"], "ionos"],
    [["ns2.wixdns.net", "ns3.wixdns.net"], "wix"],
    [["dns200.anycast.me", "ns200.anycast.me"], "ovh"],
    [["ns-1185.awsdns-20.org", "ns-386.awsdns-48.com", "ns-1959.awsdns-52.co.uk"], "route53"],
    [["ns1.dnsowl.com", "ns2.dnsowl.com"], "namesilo"],
    [["hydrogen.ns.hetzner.com", "oxygen.ns.hetzner.com", "helium.ns.hetzner.de"], "hetzner"],
    [["ns11.infomaniak.ch", "ns12.infomaniak.ch"], "infomaniak"],
    [["NS1.DOMAINCONTROL.COM"], "godaddy"],
    [["ns1.some-small-host.example"], null],
    [[], null],
  ]
  for (const [ns, want] of cases) check(`${ns[0] ?? "no nameservers"} is ${want ?? "nobody we have steps for"}`, registrarFromNameservers(ns) === want, registrarFromNameservers(ns))
  check("a lookalike host is not the provider", registrarFromNameservers(["ns1.notdomaincontrol.com"]) === null && registrarFromNameservers(["cloudflare.com.evil.example"]) === null)

  const route = readCode("app/api/domains/verify/route.ts")
  check("the verify route reads the apex's NS records, with a time limit, beside the rest", /resolveNs\(apexOf\(domain\)\)/.test(route) && /setTimeout\(\(\) => done\(\[\]\), 2500\)/.test(route) && /const dnsHostRead = dnsHostOf\(domain\)\.catch/.test(route))
  /* A live domain's answer has no set up left to draw, so it carries none. */
  const answers = route.match(/NextResponse\.json\(\{[\s\S]*?\}\)/g)?.filter((a) => /records,/.test(a) && !/live with HTTPS\./.test(a)) ?? []
  check("every answer for a domain not live yet carries dnsHost", answers.length >= 4 && answers.every((a) => /dnsHost: await dnsHostRead/.test(a)), answers.filter((a) => !/dnsHost/.test(a)))

  /* The screen, drawn: Cloudflare named by its nameservers, its grey cloud note with it. */
  const records = recordsFor("maralind.com")
  const html = renderToStaticMarkup(createElement(DnsSetup, { domain: "maralind.com", records, checks: null, status: "pending", checking: false, onCheck: () => {}, tone: "light", detectedRegistrar: "cloudflare", autoCheck: true }))
  check("the set up opens on the provider its nameservers name", /Your DNS is at/.test(html) && /Open Cloudflare DNS/.test(html) && /grey cloud/.test(html))
  const plain = renderToStaticMarkup(createElement(DnsSetup, { domain: "maralind.com", records, checks: null, status: "pending", checking: false, onCheck: () => {}, tone: "dark" }))
  check("without one it asks where the domain was bought, as before", /Bought at/.test(plain) && !/Your DNS is at/.test(plain))

  const panel = readCode("components/app/settings/domains-panel.tsx")
  check("Settings › Domains uses the detected provider until one is picked there", /const detected = registrarPicked \? null : dnsHosts\[d\.id\] \?\? null/.test(panel) && /registrarById\(detected \?\? registrarId\)/.test(panel))
  const site = readCode("components/website-builder/website-settings/domains.tsx")
  check("Website Settings › Domains hands it to the set up", /detectedRegistrar=\{dnsHosts\[d\.id\] \?\? null\}/.test(site))
}

console.log("\nD2  which address each record is for")
{
  const apex = renderToStaticMarkup(createElement(DnsSetup, { domain: "maralind.com", records: recordsFor("maralind.com"), checks: null, status: "pending", checking: false, onCheck: () => {}, tone: "light" }))
  const fors = [...apex.matchAll(/data-dns-for=""[^>]*>([^<]+)</g)].map((m) => m[1])
  check("an apex: the A record is for maralind.com, the CNAME for www.maralind.com", fors.includes("maralind.com") && fors.includes("www.maralind.com"), fors)
  const sub = renderToStaticMarkup(createElement(DnsSetup, { domain: "shop.maralind.co.uk", records: recordsFor("shop.maralind.co.uk"), checks: null, status: "pending", checking: false, onCheck: () => {}, tone: "light" }))
  check("a subdomain: its CNAME is for the subdomain itself", [...sub.matchAll(/data-dns-for=""[^>]*>([^<]+)</g)].map((m) => m[1]).join() === "shop.maralind.co.uk", sub.match(/data-dns-for=""[^>]*>[^<]+/g))

  const base = { websiteAddress: "maralind.storelib.com", creatorPageAddress: "storelib.com/maralind", locked: false, planLoading: false, loading: false, onData: () => {} }
  const pending: DomainItem = { id: "d1", domain: "maralind.com", status: "pending", purpose: "website", is_primary: true, records: recordsFor("maralind.com") } as DomainItem
  const drawn = renderToStaticMarkup(createElement(DomainsPanel, { ...base, data: { domains: [pending], schema: "current", purposes: ["website", "creator_page"] } }))
  const settingsFors = [...drawn.matchAll(/data-dns-for=""[^>]*>([^<]+)</g)].map((m) => m[1])
  check("Settings › Domains says the same under each name", settingsFors.includes("maralind.com") && settingsFors.includes("www.maralind.com"), settingsFors)
}

console.log("\nD3  checked again by itself while it waits")
{
  check("waiting for DNS is pending or verifying; a certificate being issued and a live domain are not", isWaitingForDns("pending") && isWaitingForDns("verifying") && !isWaitingForDns("ssl_provisioning") && !isWaitingForDns("active") && !isWaitingForDns(null))
  for (const [file, ref] of [["components/app/settings/domains-panel.tsx", "dataRef.current?.domains"], ["components/website-builder/website-settings/domains.tsx", "lastDomains"]] as const) {
    const src = readCode(file)
    const effect = src.slice(src.indexOf("const waitingDns"), src.indexOf("const waitingDns") + 600)
    check(`${file}: once on open, then the slowing pace, only while the tab is in front`, /tick\(\)\s*\n\s*return slowingPoll\(tick, 20000\)/.test(effect) && /document\.visibilityState !== "visible"/.test(effect) && effect.includes(ref) && /isWaitingForDns\(d\.status\)/.test(effect), effect)
  }
  const panel = readCode("components/app/settings/domains-panel.tsx")
  check("Settings: a quiet check that is still waiting keeps the last line and fixes, and updates each record", /if \(quiet && status !== "active" && !r\.verified\) \{\s*setResults\(\(all\) => \(\{ \.\.\.all, \[d\.id\]: \{ tone: all\[d\.id\]\?\.tone \?\? "wait", message: all\[d\.id\]\?\.message \?\? "", fixes: all\[d\.id\]\?\.fixes \?\? \[\], checks:/.test(panel))
  const site = readCode("components/website-builder/website-settings/domains.tsx")
  check("Website Settings: the same", /if \(quiet && !r\.verified\) \{\s*if \(Array\.isArray\(r\.checks\)\) setChecked\(\(all\) => \(\{ \.\.\.all, \[d\.id\]: \{ result: all\[d\.id\]\?\.result \?\? null, fixes: all\[d\.id\]\?\.fixes \?\? \[\], checks: r\.checks \?\? null \} \}\)\)\s*return/.test(site))
  check("and it says so under Wait", /autoCheck\s*\n?\s*\/>/.test(site) || /autoCheck\n/.test(site))
  const html = renderToStaticMarkup(createElement(DnsSetup, { domain: "maralind.com", records: recordsFor("maralind.com"), checks: null, status: "pending", checking: false, onCheck: () => {}, tone: "dark", autoCheck: true }))
  check("the Wait step says the page checks again on its own", /This page checks again on its own\./.test(html))
}

console.log("\nD4  what a check that did not pass says first")
{
  const c = (state: RecordCheck["state"], type: RecordCheck["type"] = "A"): RecordCheck => ({ type, name: type === "A" ? "@" : "www", state, seen: state === "conflict" ? ["198.185.159.144"] : [] })
  check("something else on a record: change it, waiting will not", /points somewhere else/.test(pendingMessage([c("conflict"), c("found", "CNAME")])))
  check("some in: still waiting for the rest", /Some records are in/.test(pendingMessage([c("found"), c("missing", "CNAME")])))
  check("none yet, or not read: the usual wait", /not showing yet/.test(pendingMessage([c("missing"), c("missing", "CNAME")])) && /not showing yet/.test(pendingMessage(null)))
  check("the verify route opens a failed check with it", /: pendingMessage\(checks\),/.test(readCode("app/api/domains/verify/route.ts")))
}

console.log("\nD5  the recommended address is ours while a certificate is issued")
{
  const route = readCode("app/api/domains/verify/route.ts")
  check("the diagnostics get the addresses the full check accepts", /await runDiagnostics\(domain, warnings, issues, await servingIps\(recommended\.ipv4\)\)/.test(route))
  const diag = route.slice(route.indexOf("async function runDiagnostics"))
  check("and read conflicts and the proxy against them, not the two fixed ones", /aRecords\.filter\(\(ip\) => !expectedIps\.includes\(ip\)\)/.test(diag) && /!aRecords\.some\(\(ip\) => expectedIps\.includes\(ip\)\)/.test(diag) && !/SERVING_IPS\.includes/.test(diag))
}

console.log("\ncopy")
{
  const files = ["lib/custom-domains/dns-help.ts", "components/domains/dns-setup.tsx"]
  for (const f of files) {
    const src = readCode(f)
    check(`${f}: no em dashes, none of the banned words`, !/—/.test(src) && !/\b(unlock|elevate|seamless|powerful|effortless(ly)?|supercharge)\b/i.test(src))
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) {
  console.log(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(1)
}
