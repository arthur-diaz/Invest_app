export default function PageWrapper({ title, subtitle, children }) {
  return (
    <div className="p-6 max-w-screen-2xl mx-auto">
      {title && (
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-primary">{title}</h1>
          {subtitle && (
            <p className="text-sm text-secondary mt-1">{subtitle}</p>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
