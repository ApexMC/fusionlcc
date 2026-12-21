import { BUSINESS_ADDRESS, SITE_NAME, SITE_URL } from "../site"

export type EmailAction = { label: string; url: string; showUrl?: boolean }
export type EmailDetails = {
  heading?: string
  rows: [label: string, value: string][]
  action?: EmailAction
}
type EmailBlock = string | EmailDetails | EmailAction | { text: string; linkify: true }

export type EmailMessage = {
  subject: string
  category: string
  title: string
  blocks: EmailBlock[]
}

const { streetAddress, addressLocality, addressRegion, postalCode } = BUSINESS_ADDRESS
const address = `${streetAddress}, ${addressLocality}, ${addressRegion} ${postalCode}`
const logoUrl = `${SITE_URL}/images/logos/limitless_logo.png`
const linkStyle = "color:#6b21a8;font-weight:700;text-decoration:underline;overflow-wrap:anywhere;"
const paragraphStyle = "margin:0 0 16px;font-size:16px;line-height:25px;overflow-wrap:anywhere;"
const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => entities[character])
}

function webUrl(value: string) {
  return /^https?:\/\//i.test(value) && URL.canParse(value) ? escapeHtml(value) : null
}

function renderParagraphs(text: string, linkify = false) {
  const escaped = linkify
    ? text.split(/(https?:\/\/[^\s<>"']+)/gi).map((part, index) => {
        if (index % 2 === 0) return escapeHtml(part)
        const url = part.replace(/[.,;!]+$/, "")
        const href = webUrl(url)
        return href
          ? `<a href="${href}" style="${linkStyle}">${href}</a>${escapeHtml(part.slice(url.length))}`
          : escapeHtml(part)
      }).join("")
    : escapeHtml(text)

  return escaped.split(/(?:\r?\n)[ \t]*(?:\r?\n)+/).map((paragraph) =>
    `<p style="${paragraphStyle}">${paragraph.replace(/\r?\n/g, "<br>")}</p>`,
  ).join("\n")
}

function renderAction({ label, url, showUrl }: EmailAction) {
  const href = webUrl(url)
  if (!href) return renderParagraphs(`${label}: ${url}`)

  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;">
    <tr><td bgcolor="#6b21a8" style="border-radius:8px;mso-padding-alt:12px 20px;">
      <a href="${href}" style="display:inline-block;padding:12px 20px;border:1px solid #6b21a8;border-radius:8px;background-color:#6b21a8;color:#ffffff;font-size:15px;font-weight:700;line-height:20px;text-decoration:none;mso-padding-alt:0;">${escapeHtml(label)}</a>
    </td></tr>
  </table>${showUrl ? `<p style="margin:0 0 16px;color:#5b5165;font-size:13px;line-height:20px;overflow-wrap:anywhere;">If the button doesn’t open, copy this link into your browser:<br><a href="${href}" style="${linkStyle}">${href}</a></p>` : ""}`
}

function renderBlock(block: EmailBlock): string {
  if (typeof block === "string") return renderParagraphs(block)
  if ("text" in block) return renderParagraphs(block.text, block.linkify)
  if ("url" in block) return renderAction(block)

  const rows = block.rows.map(([label, value], index) => {
    const divider = index ? "border-top:1px solid #e8dff1;" : ""
    return `<tr>
      <th scope="row" align="left" valign="top" style="width:34%;padding:9px 12px 9px 0;color:#574269;font-weight:700;${divider}">${escapeHtml(label)}</th>
      <td valign="top" style="padding:9px 0;color:#21192a;overflow-wrap:anywhere;${divider}">${escapeHtml(value).replace(/\r?\n/g, "<br>")}</td>
    </tr>`
  }).join("")

  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px;">
    <tr><td bgcolor="#f8f3fc" style="padding:9px 16px;border:1px solid #e8dff1;border-radius:8px;">
      ${block.heading ? `<h2 style="margin:7px 0 1px;color:#32184a;font-size:16px;line-height:23px;overflow-wrap:anywhere;">${escapeHtml(block.heading)}</h2>` : ""}
      <table width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:14px;line-height:21px;table-layout:fixed;">${rows}</table>
      ${block.action ? `<div style="padding-top:8px;">${renderAction(block.action)}</div>` : ""}
    </td></tr>
  </table>`
}

function blockText(block: EmailBlock) {
  if (typeof block === "string") return block
  if ("text" in block) return block.text
  if ("url" in block) return `${block.label}: ${block.url}`
  return [
    block.heading,
    ...block.rows.map(([label, value]) => `${label}: ${value}`),
    block.action && `${block.action.label}: ${block.action.url}`,
  ].filter(Boolean).join("\n")
}

export function renderEmail({ subject, category, title, blocks }: EmailMessage) {
  const text = [title, ...blocks.map(blockText), `${SITE_NAME}\n${address}\n${SITE_URL}`].join("\n\n")
  // Inline styles and presentation tables provide a usable layout in email clients that strip CSS.
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(subject)}</title>
  <style>
    @media only screen and (max-width:480px) {
      .email-gutter { padding-left:18px !important; padding-right:18px !important; }
      .email-title { font-size:26px !important; line-height:32px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f3eef7;color:#21192a;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f3eef7" style="font-family:Arial,Helvetica,sans-serif;">
    <tr><td align="center" style="padding:24px 12px 28px;">
      <!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;text-align:left;">
        <tr><td class="email-gutter" bgcolor="#2e1065" style="padding:17px 30px;border-top:4px solid #a855f7;border-radius:12px 12px 0 0;">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td width="96" align="center" valign="middle" bgcolor="#ffffff" style="width:96px;padding:4px;border-radius:7px;">
                <img src="${logoUrl}" width="88" height="46" alt="" style="display:block;width:88px;height:46px;border:0;">
              </td>
              <td valign="middle" style="padding-left:14px;color:#ffffff;font-size:17px;font-weight:700;line-height:22px;">${escapeHtml(SITE_NAME)}</td>
            </tr>
          </table>
        </td></tr>
        <tr><td class="email-gutter" bgcolor="#ffffff" style="padding:24px 30px 10px;border-left:1px solid #e8dff1;border-right:1px solid #e8dff1;color:#21192a;">
          <p style="margin:0 0 8px;color:#6b21a8;font-size:12px;font-weight:700;line-height:17px;letter-spacing:1.2px;text-transform:uppercase;">${escapeHtml(category)}</p>
          <h1 class="email-title" style="margin:0 0 18px;color:#21192a;font-size:32px;line-height:38px;letter-spacing:-0.6px;overflow-wrap:anywhere;">${escapeHtml(title)}</h1>
          ${blocks.map(renderBlock).join("\n")}
        </td></tr>
        <tr><td class="email-gutter" bgcolor="#faf7fc" style="padding:16px 30px;border:1px solid #e8dff1;border-radius:0 0 12px 12px;color:#5b5165;font-size:13px;line-height:20px;">
          ${escapeHtml(address)}<br>
          <a href="${SITE_URL}" style="${linkStyle}">fusionlcc.com</a>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`
  return { subject, text, html }
}
