export function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Reads `<tag>value</tag>` pairs from a small XML document. */
export function xmlFields(xml: string): Record<string, string> {
  const out: Record<string, string> = {};
  const pattern = /<([a-zA-Z][\w:.-]*)(?:\s[^>]*)?>([^<]*)<\/\1>/g;
  for (const match of xml.matchAll(pattern)) {
    const [, tag, value] = match;
    if (tag && value !== undefined) out[tag] = decodeXmlEntities(value.trim());
  }
  return out;
}

/** Reads the attributes of every `<tag ...>` element in a small XML document. */
export function xmlElements(xml: string, tag: string): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  const pattern = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, "g");
  for (const match of xml.matchAll(pattern)) {
    const attributes = match[1] ?? "";
    const inner = decodeXmlEntities((match[2] ?? "").trim());
    const record: Record<string, string> = { "#text": inner };
    for (const attr of attributes.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) {
      const [, name, value] = attr;
      if (name && value !== undefined) record[name] = decodeXmlEntities(value);
    }
    out.push(record);
  }
  return out;
}
