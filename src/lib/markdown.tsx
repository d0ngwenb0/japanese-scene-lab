import type { ReactNode } from 'react';

const LATEX_COMMANDS: Record<string, string> = {
  rightarrow: '→',
  to: '→',
  longrightarrow: '→',
  Rightarrow: '⇒',
  implies: '⇒',
  Longrightarrow: '⇒',
  leftarrow: '←',
  longleftarrow: '←',
  Leftarrow: '⇐',
  Longleftarrow: '⇐',
  leftrightarrow: '↔',
  longleftrightarrow: '↔',
  Leftrightarrow: '⇔',
  Longleftrightarrow: '⇔',
  iff: '⇔',
  uparrow: '↑',
  downarrow: '↓',
  updownarrow: '↕',
  nearrow: '↗',
  searrow: '↘',
  mapsto: '↦',
  approx: '≈',
  simeq: '≃',
  cong: '≅',
  sim: '〜',
  equiv: '≡',
  neq: '≠',
  ne: '≠',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  ll: '≪',
  gg: '≫',
  times: '×',
  cdot: '·',
  div: '÷',
  pm: '±',
  mp: '∓',
  circ: '○',
  bullet: '•',
  star: '★',
  checkmark: '✓',
  triangle: '△',
  dots: '…',
  ldots: '…',
  cdots: '…',
  infty: '∞',
  therefore: '∴',
  because: '∵',
  degree: '°',
  forall: '∀',
  exists: '∃',
  nexists: '∄',
  in: '∈',
  notin: '∉',
  ni: '∋',
  subset: '⊂',
  supset: '⊃',
  subseteq: '⊆',
  supseteq: '⊇',
  cup: '∪',
  cap: '∩',
  emptyset: '∅',
  varnothing: '∅',
  land: '∧',
  wedge: '∧',
  lor: '∨',
  vee: '∨',
  neg: '¬',
  lnot: '¬',
  propto: '∝',
  parallel: '∥',
  perp: '⊥',
  angle: '∠',
  oplus: '⊕',
  otimes: '⊗',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'φ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  quad: ' ',
  qquad: '  ',
};

const BARE_LATEX_RE = new RegExp(
  `\\\\(${Object.keys(LATEX_COMMANDS)
    .sort((a, b) => b.length - a.length)
    .join('|')})(?![a-zA-Z])`,
  'g',
);

const TEXT_WRAPPER_RE =
  /\\(?:text|textrm|textbf|textit|texttt|textsf|mathrm|mathbf|mathit|mathsf|mathtt|mathcal|mathbb|operatorname|mbox|underline|overline|hat|bar|tilde|vec)\{([^{}]*)\}/g;

const COLOR_TEXT_RE = /\\(?:textcolor|colorbox)\{[^{}]*\}\{([^{}]*)\}/g;
const FRAC_RE = /\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g;
const SQRT_RE = /\\sqrt(?:\[[^\[\]]*\])?\{([^{}]+)\}/g;
const BOXED_RE = /\\boxed\{([^{}]*)\}/g;
const OVERSET_RE = /\\overset\{([^{}]*)\}\{([^{}]*)\}/g;
const UNDERSET_RE = /\\underset\{([^{}]*)\}\{([^{}]*)\}/g;
const XRIGHTARROW_RE = /\\xrightarrow(?:\[([^\[\]]*)\])?\{([^{}]*)\}/g;
const XLEFTARROW_RE = /\\xleftarrow(?:\[([^\[\]]*)\])?\{([^{}]*)\}/g;

function convertLatexExpr(expr: string): string {
  let out = expr;
  const escapedBraces: string[] = [];
  out = out.replace(/\\([{}])/g, (_m, brace: string) => {
    const idx = escapedBraces.length;
    escapedBraces.push(brace);
    return `\u0000ESC_BRACE_${idx}\u0000`;
  });

  // 兼容 aligned / array / cases 等环境标记与行列分隔
  out = out
    .replace(/\\begin\{[^}]+\}(?:\{[^{}]*\})?/g, '')
    .replace(/\\end\{[^}]+\}/g, '')
    .replace(/\\\\(?=\s|$|\S)/g, '\n')
    .replace(/(^|[^\\])&/g, '$1 ');

  for (let pass = 0; pass < 8; pass += 1) {
    const next = out
      .replace(FRAC_RE, '$1/$2')
      .replace(SQRT_RE, '√($1)')
      .replace(BOXED_RE, '[$1]')
      .replace(COLOR_TEXT_RE, '$1')
      .replace(TEXT_WRAPPER_RE, '$1')
      .replace(OVERSET_RE, '$2（$1）')
      .replace(UNDERSET_RE, '$2（$1）')
      .replace(XRIGHTARROW_RE, (_m, below: string | undefined, above: string) => {
        const label = [above.trim(), below?.trim()].filter(Boolean).join('/');
        return label ? `─(${label})→` : '→';
      })
      .replace(XLEFTARROW_RE, (_m, below: string | undefined, above: string) => {
        const label = [above.trim(), below?.trim()].filter(Boolean).join('/');
        return label ? `←(${label})─` : '←';
      });
    if (next === out) break;
    out = next;
  }

  out = out
    .replace(/\\color\{[^{}]*\}/g, '')
    .replace(
      /\\(?:displaystyle|textstyle|scriptstyle|scriptscriptstyle|limits|nolimits|left|right|bigl?|bigr?|Bigl?|Bigr?|biggl?|biggr?|Biggl?|Biggr?)\b/g,
      '',
    )
    .replace(/\\[,;:]/g, ' ')
    .replace(/\\!/g, '')
    .replace(/\\([%&_#$])/g, '$1')
    .replace(/\\([a-zA-Z]+)(?![a-zA-Z])/g, (match, cmd: string) =>
      Object.hasOwn(LATEX_COMMANDS, cmd) ? LATEX_COMMANDS[cmd] : match,
    );

  for (let pass = 0; pass < 4; pass += 1) {
    const next = out.replace(/\{([^{}]*)\}/g, '$1');
    if (next === out) break;
    out = next;
  }

  out = out.replace(
    /\u0000ESC_BRACE_(\d+)\u0000/g,
    (_m, idx: string) => escapedBraces[Number(idx)] ?? '',
  );

  return out
    .split('\n')
    .map((line) => line.replace(/ {2,}/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function shouldConvertDollarMath(expr: string): boolean {
  if (/\\[a-zA-Z,;:!%&_#{}]/.test(expr)) return true;
  if (/^\s|\s$/.test(expr)) return false;
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(expr)) return false;
  if (/^\d[\d.,]*[-–—]?$/.test(expr)) return false;
  return /[=<>+\-*/^_~]/.test(expr);
}

/** 将 AI 输出中的常见 LaTeX 公式/箭头符号转为可读 Unicode 文本（不影响代码段与普通金额）。 */
export function normalizeLatex(text: string): string {
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => convertLatexExpr(expr))
    .replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr: string) => convertLatexExpr(expr))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_m, expr: string) => convertLatexExpr(expr))
    .replace(/\$([^$\n]+?)\$/g, (match, expr: string) =>
      shouldConvertDollarMath(expr) ? convertLatexExpr(expr) : match,
    )
    .replace(BARE_LATEX_RE, (_m, cmd: string) => LATEX_COMMANDS[cmd] ?? _m);
}

function normalizeLatexOutsideCode(value: string): string {
  return value
    .split(/(`[^`\n]+`)/g)
    .map((part) =>
      part.startsWith('`') && part.endsWith('`') && part.length >= 2 ? part : normalizeLatex(part),
    )
    .join('');
}

interface ListMarker {
  indent: number;
  ordered: boolean;
  start: number;
  content: string;
}

function lineIndent(line: string): number {
  const match = line.match(/^(\s*)/);
  return match ? match[1].replace(/\t/g, '  ').length : 0;
}

function matchListMarker(line: string): ListMarker | null {
  const unordered = line.match(/^(\s*)[-*+]\s+(.*)$/);
  if (unordered) {
    return {
      indent: unordered[1].replace(/\t/g, '  ').length,
      ordered: false,
      start: 1,
      content: unordered[2],
    };
  }
  const ordered = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/);
  if (ordered) {
    return {
      indent: ordered[1].replace(/\t/g, '  ').length,
      ordered: true,
      start: Number(ordered[2]),
      content: ordered[3],
    };
  }
  return null;
}

const INLINE_PATTERN =
  /(\*\*(?:(?!\*\*)[\s\S])+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]]+\]\([^)\s]+\)|~~[^~\n]+~~|<br\s*\/?>)/gi;

/** 轻量 Markdown 解析：标题、嵌套列表与续行、代码、引用、表格、LaTeX 公式、粗体/斜体/行内代码/链接。 */
export function renderMarkdown(text: string): ReactNode {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  const renderInlineTokens = (segment: string, prefix: string): ReactNode[] => {
    const parts = segment.split(INLINE_PATTERN);
    return parts.map((part, index) => {
      if (!part) return null;
      const k = `${prefix}-${index}-${part.slice(0, 8)}`;
      if (/^<br\s*\/?>$/i.test(part)) return <br key={k} />;
      if (/^\*\*(?:(?!\*\*)[\s\S])+\*\*$/.test(part)) {
        return <strong key={k}>{renderInlineTokens(part.slice(2, -2), `${k}-b`)}</strong>;
      }
      if (/^\*[^*\n]+\*$/.test(part)) {
        return <em key={k}>{renderInlineTokens(part.slice(1, -1), `${k}-i`)}</em>;
      }
      if (/^`[^`]+`$/.test(part)) return <code key={k}>{part.slice(1, -1)}</code>;
      if (/^~~[^~\n]+~~$/.test(part)) {
        return <del key={k}>{renderInlineTokens(part.slice(2, -2), `${k}-d`)}</del>;
      }
      const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (link && /^(https?:\/\/|mailto:)/i.test(link[2])) {
        return (
          <a key={k} href={link[2]} target="_blank" rel="noreferrer">
            {link[1]}
          </a>
        );
      }
      return <span key={k}>{part}</span>;
    });
  };

  const inline = (value: string): ReactNode[] =>
    renderInlineTokens(normalizeLatexOutsideCode(value), `in-${key++}`);

  const isBlockStart = (line: string, next?: string): boolean => {
    const trimmed = line.trim();
    return (
      !trimmed ||
      /^```/.test(trimmed) ||
      /^(?:\$\$|\\\[)/.test(trimmed) ||
      /^#{1,6}\s+/.test(trimmed) ||
      /^>\s?/.test(trimmed) ||
      /^[-*+]\s+/.test(trimmed) ||
      /^\d+[.)]\s+/.test(trimmed) ||
      /^([-*_])\s*\1\s*\1/.test(trimmed) ||
      (trimmed.includes('|') && !!next && /^\s*\|?[\s:|-]+\|/.test(next))
    );
  };

  const parseList = (startIdx: number): { node: ReactNode; nextIdx: number } => {
    const first = matchListMarker(lines[startIdx])!;
    const baseIndent = first.indent;
    const ordered = first.ordered;
    const startNum = first.start;
    const items: ReactNode[] = [];
    let idx = startIdx;

    while (idx < lines.length) {
      const marker = matchListMarker(lines[idx]);
      if (!marker || marker.indent !== baseIndent || marker.ordered !== ordered) break;

      const itemParts: ReactNode[] = [];
      let contentLines: string[] = [marker.content];
      let hasHeadLine = true;
      idx += 1;

      const flushContent = () => {
        if (!contentLines.length) return;
        contentLines.forEach((lineText, linePos) => {
          if (hasHeadLine && linePos === 0 && itemParts.length === 0) {
            itemParts.push(<span key={key++}>{inline(lineText)}</span>);
          } else {
            itemParts.push(
              <span className="md-li-cont" key={key++}>
                {inline(lineText.trim())}
              </span>,
            );
          }
        });
        contentLines = [];
        hasHeadLine = false;
      };

      while (idx < lines.length) {
        const nextLine = lines[idx];
        const nextTrimmed = nextLine.trim();

        if (!nextTrimmed) {
          let peek = idx + 1;
          while (peek < lines.length && !lines[peek].trim()) peek += 1;
          if (peek >= lines.length) {
            idx = peek;
            break;
          }
          const peekMarker = matchListMarker(lines[peek]);
          if (peekMarker && peekMarker.indent === baseIndent && peekMarker.ordered === ordered) {
            idx = peek;
            break;
          }
          if (
            (peekMarker && peekMarker.indent > baseIndent) ||
            (!peekMarker && lineIndent(lines[peek]) > baseIndent)
          ) {
            idx = peek;
            continue;
          }
          break;
        }

        const subMarker = matchListMarker(nextLine);
        if (subMarker) {
          if (subMarker.indent > baseIndent) {
            flushContent();
            const nested = parseList(idx);
            itemParts.push(nested.node);
            idx = nested.nextIdx;
            continue;
          }
          break;
        }

        if (
          lineIndent(nextLine) > baseIndent &&
          !/^```/.test(nextTrimmed) &&
          !/^#{1,6}\s+/.test(nextTrimmed)
        ) {
          contentLines.push(nextLine);
          idx += 1;
          continue;
        }

        break;
      }

      flushContent();
      items.push(<li key={key++}>{itemParts}</li>);
    }

    const node = ordered ? (
      <ol key={key++} start={startNum !== 1 ? startNum : undefined}>
        {items}
      </ol>
    ) : (
      <ul key={key++}>{items}</ul>
    );
    return { node, nextIdx: idx };
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^```/.test(trimmed)) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre key={key++}>
          <code>{code.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    if (trimmed === '$$' || trimmed === '\\[') {
      const closing = trimmed === '$$' ? '$$' : '\\]';
      const mathLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== closing) {
        mathLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim() === closing) {
        i += 1;
      }
      const renderedMath = convertLatexExpr(mathLines.join('\n'));
      if (renderedMath) {
        blocks.push(<p key={key++}>{renderedMath}</p>);
      }
      continue;
    }

    if (
      (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 4) ||
      (trimmed.startsWith('\\[') && trimmed.endsWith('\\]') && trimmed.length > 4)
    ) {
      blocks.push(<p key={key++}>{inline(trimmed)}</p>);
      i += 1;
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = Math.min(heading[1].length, 3);
      const content = inline(heading[2]);
      blocks.push(
        level === 1 ? (
          <h3 key={key++}>{content}</h3>
        ) : level === 2 ? (
          <h4 key={key++}>{content}</h4>
        ) : (
          <h5 key={key++}>{content}</h5>
        ),
      );
      i += 1;
      continue;
    }

    if (/^([-*_])\s*\1\s*\1[\s\-*_]*$/.test(trimmed)) {
      blocks.push(<hr key={key++} />);
      i += 1;
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quote.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote key={key++}>
          <p>{inline(quote.join(' '))}</p>
        </blockquote>,
      );
      continue;
    }

    if (matchListMarker(line)) {
      const list = parseList(i);
      blocks.push(list.node);
      i = list.nextIdx;
      continue;
    }

    if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|/.test(lines[i + 1])) {
      const cells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());
      const header = cells(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(cells(lines[i]));
        i += 1;
      }
      blocks.push(
        <div className="md-table-wrap" key={key++}>
          <table>
            <thead>
              <tr>
                {header.map((cell, index) => (
                  <th key={index}>{inline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    const paragraph: string[] = [line];
    i += 1;
    while (i < lines.length && !isBlockStart(lines[i], lines[i + 1])) {
      paragraph.push(lines[i]);
      i += 1;
    }
    blocks.push(<p key={key++}>{inline(paragraph.join('\n'))}</p>);
  }

  return <>{blocks}</>;
}
