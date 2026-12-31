function SectionTitle({ id, num, children }) {
  return (
    <h2 className={`section-title pane pane-${id}`} id={`admin-${id}`}>
      <span>{num}</span>
      {children}
    </h2>
  );
}

export { SectionTitle };
