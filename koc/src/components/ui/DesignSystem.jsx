import React from 'react';

export function Button({ as: Component = 'button', variant = 'primary', size = 'md', className = '', children, ...props }) {
  return <Component className={`ds-btn ds-btn-${variant} ds-btn-${size} ${className}`.trim()} {...props}>{children}</Component>;
}

export function Card({ as: Component = 'section', elevated = true, className = '', children, ...props }) {
  return <Component className={`ds-card${elevated ? ' ds-card-elevated' : ''} ${className}`.trim()} {...props}>{children}</Component>;
}

export function Badge({ tone = 'neutral', className = '', children, ...props }) {
  return <span className={`ds-badge ds-badge-${tone} ${className}`.trim()} {...props}>{children}</span>;
}

export function Avatar({ name = '', src = '', size = 'md', className = '', ...props }) {
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '?';
  return (
    <span className={`ds-avatar ds-avatar-${size} ${className}`.trim()} aria-label={name || 'Avatar'} {...props}>
      {src ? <img src={src} alt="" /> : initials}
    </span>
  );
}

export function StatCard({ label, value, icon, trend, className = '', ...props }) {
  return (
    <Card className={`ds-stat-card ${className}`.trim()} {...props}>
      {icon && <span className="ds-stat-icon" aria-hidden="true">{icon}</span>}
      <span className="ds-stat-value">{value}</span>
      <span className="ds-stat-label">{label}</span>
      {trend && <span className="ds-stat-trend">{trend}</span>}
    </Card>
  );
}

export function SectionHeader({ eyebrow, title, action, className = '', children }) {
  return (
    <div className={`ds-section-header ${className}`.trim()}>
      <div>
        {eyebrow && <span className="ds-eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {children && <p>{children}</p>}
      </div>
      {action && <div className="ds-section-action">{action}</div>}
    </div>
  );
}

export function Input({ label, className = '', id, ...props }) {
  const inputId = id || `ds-input-${String(label || 'field').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <label className={`ds-field ${className}`.trim()} htmlFor={inputId}>
      {label && <span>{label}</span>}
      <input id={inputId} {...props} />
    </label>
  );
}
