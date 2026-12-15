import "katex/dist/katex.min.css";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";

function normalizeMathDelimiters(content) {
  if (typeof content !== "string") return content;

  return content
    .split(/(```[\s\S]*?```)/g)
    .map((segment, index) => {
      if (index % 2 === 1) return segment;

      return segment
        .replace(/\\\[([\s\S]*?)\\\]/g, (_, expression) => `\n$$${expression}$$\n`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_, expression) => `$${expression}$`);
    })
    .join("");
}

export default function MarkdownContent({ children, ...props }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkMath]}
      rehypePlugins={[rehypeKatex]}
      {...props}
    >
      {normalizeMathDelimiters(children)}
    </ReactMarkdown>
  );
}
