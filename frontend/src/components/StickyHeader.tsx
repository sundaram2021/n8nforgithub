

type Props = {
    url?: string;
    text?: string;
    speedMs?: number; // lower = faster
    fixed?: boolean;  // stays on screen during scroll
};

export default function BreakingNewsTicker({
    url = "https://sundaram2021.vercel.app",
    text = "The author of this project is actively seeking job opportunities — click here to view the portfolio and connect!",
    speedMs = 16000,
    fixed = true,
}: Props) {
    const items = [text]; // duplicate for seamless loop

    return (
        <div
            className={` top-0 z-[1000] w-full bg-yellow-400 text-black shadow-lg text-xl mx-auto text-center`}
            role="region"
            aria-label="Important announcement"
        >
            <div className="h-[2px] w-full bg-black/20" />
            <div className="relative overflow-hidden">
                {/* subtle edge fades */}
                <div className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-yellow-400 to-yellow-400/0" />
                <div className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-yellow-400 to-yellow-400/0" />

                <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block focus:outline-none"
                    aria-label="Open Sundaram's portfolio in a new tab"
                >
                    <div
                        className="ticker-track ltr"
                        style={{ ["--speed" as any]: `${speedMs}ms` }}
                    >
                        {items.map((msg, i) => (
                            <div key={i} className="ticker-item">
                                <strong className="font-extrabold">{msg}</strong>
                            </div>
                        ))}
                    </div>
                </a>
            </div>
            <div className="h-[2px] w-full bg-black/20" />
        </div>
    );
}
