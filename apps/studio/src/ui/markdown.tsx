import type { ComponentChildren } from "preact";

/**
 * The little Markdown that answers use: paragraphs, lists, headings, bold, italics and code.
 * Built as elements, never as HTML, so nothing in a message can run or style the page.
 */
export function Markdown({ text }: { text: string }) {
  const blocks: ComponentChildren[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let at = 0;
  while (at < lines.length) {
    const line = lines[at]!;
    if (!line.trim()) {
      at++;
      continue;
    }
    if (line.startsWith("```")) {
      const code: string[] = [];
      at++;
      while (at < lines.length && !lines[at]!.startsWith("```")) code.push(lines[at++]!);
      at++;
      blocks.push(
        <pre key={blocks.length}>
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push(
        <p key={blocks.length} class="heading">
          <strong>{inline(heading[2]!)}</strong>
        </p>,
      );
      at++;
      continue;
    }
    const bullet = /^\s*[-*+]\s+/;
    const numbered = /^\s*\d+[.)]\s+/;
    if (bullet.test(line) || numbered.test(line)) {
      const marker = bullet.test(line) ? bullet : numbered;
      const items: string[] = [];
      while (at < lines.length && (marker.test(lines[at]!) || (items.length && /^\s{2,}\S/.test(lines[at]!)))) {
        const next = lines[at++]!;
        if (marker.test(next)) items.push(next.replace(marker, ""));
        else items[items.length - 1] += ` ${next.trim()}`;
      }
      const List = marker === bullet ? "ul" : "ol";
      blocks.push(
        <List key={blocks.length}>
          {items.map((item, n) => (
            <li key={n}>{inline(item)}</li>
          ))}
        </List>,
      );
      continue;
    }
    const paragraph: string[] = [];
    while (
      at < lines.length &&
      lines[at]!.trim() &&
      !bullet.test(lines[at]!) &&
      !numbered.test(lines[at]!) &&
      !lines[at]!.startsWith("```")
    )
      paragraph.push(lines[at++]!);
    blocks.push(<p key={blocks.length}>{inline(paragraph.join("\n"))}</p>);
  }
  return <>{blocks}</>;
}

/** Bold, italics and code inside a line. */
function inline(text: string): ComponentChildren[] {
  const parts: ComponentChildren[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+?)\*\*|__([^_]+?)__|(?<![\w*])\*([^*\s][^*]*?)\*(?!\w)|(?<!\w)_([^_\s][^_]*?)_(?!\w)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const [, code, bold, boldToo, italic, italicToo] = match;
    const key = parts.length;
    if (code !== undefined) parts.push(<code key={key}>{code}</code>);
    else if (bold !== undefined || boldToo !== undefined) parts.push(<strong key={key}>{inline(bold ?? boldToo!)}</strong>);
    else parts.push(<em key={key}>{inline(italic ?? italicToo!)}</em>);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
