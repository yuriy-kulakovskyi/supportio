import Markdown from 'markdown-to-jsx';

export function MarkdownContent({
  children,
  className,
}: {
  children: string;
  className: string;
}) {
  return (
    <Markdown
      className={`markdown-content ${className}`}
      options={{ disableParsingRawHTML: true }}
    >
      {children}
    </Markdown>
  );
}
