/** Bar and percentage for a file being sent; at 100% the server is still saving it. */
export default function UploadProgress({ percent }: { percent: number }) {
  return (
    <span className="mt-3 flex w-full max-w-xs flex-col items-center gap-1.5">
      <span
        role="progressbar"
        aria-label="Upload progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="block h-1.5 w-full overflow-hidden rounded-full bg-black/10"
      >
        <span
          className="block h-full rounded-full bg-[#c76f42] transition-[width]"
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className="text-xs font-semibold text-[#30363d]">
        {percent < 100 ? `${percent}%` : "Saving…"}
      </span>
    </span>
  );
}
