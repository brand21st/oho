import { serverText } from '@/lib/server-text'

export function WhyBook() {
  return (
    <section
      aria-labelledby="why"
      className="rounded-[1.25rem] bg-ink px-6 py-8 text-paper sm:px-10"
    >
      <h2 id="why" className="text-[1.375rem] font-semibold tracking-tight">
        {serverText.why.title}
      </h2>
      <ul className="mt-5 grid gap-6 md:grid-cols-3 md:gap-10">
        {serverText.why.points.map((point) => (
          <li key={point.title}>
            <h3 className="font-sans font-semibold text-marigold">{point.title}</h3>
            <p className="mt-1 max-w-[42ch]">{point.body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
