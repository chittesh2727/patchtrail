export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const iconSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconSize} rounded-lg bg-gradient-to-br from-violet-600 via-blue-600 to-cyan-500 p-[1px] shadow-sm shadow-violet-500/20`}
      >
        <div className="w-full h-full rounded-[7px] bg-[#0B0C10] flex items-center justify-center">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="w-4 h-4 text-violet-400"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="6" cy="6" r="2.5" className="fill-violet-500/30 stroke-violet-400" />
            <circle cx="18" cy="7" r="2.5" className="fill-blue-500/30 stroke-blue-400" />
            <circle cx="17" cy="18" r="2.5" className="fill-cyan-500/30 stroke-cyan-400" />
            <path d="M8.5 6.3L15.5 6.8" stroke="#8B5CF6" />
            <path d="M7.6 8L15.3 16.2" stroke="#06B6D4" />
          </svg>
        </div>
      </div>
      <div className="flex flex-col leading-none">
        <span className={`${textSize} font-semibold tracking-tight text-[var(--text-primary)]`}>
          Patch<span className="text-violet-400">Trail</span>
        </span>
      </div>
    </div>
  );
}
