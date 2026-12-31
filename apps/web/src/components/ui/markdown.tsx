import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/cn';

/** Texto con formato que escribe la organización. El HTML no se interpreta y los enlaces abren aparte. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn('prose', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        // Una imagen de otro sitio le daría a ese sitio la dirección de cada participante.
        disallowedElements={['img']}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
