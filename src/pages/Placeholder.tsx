export function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <>
      <header className="page-header"><h1 className="page-title">{title}</h1></header>
      <main className="page-body"><p className="muted center-text">{text}</p></main>
    </>
  )
}
