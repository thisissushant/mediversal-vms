"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="card max-w-md p-8 text-center">
        <div className="kicker mb-2">Something went wrong</div>
        <h1 className="text-2xl font-extrabold">We couldn&apos;t load this page</h1>
        <p className="hindi mt-1 text-slate">कृपया पुनः प्रयास करें या सुरक्षा डेस्क से संपर्क करें।</p>
        <p className="mt-2 text-slate">Please try again, or ask at the security desk.</p>
        <button className="btn btn-primary mt-5" onClick={reset}>Try again</button>
      </div>
    </div>
  );
}
