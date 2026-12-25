import type { InputHTMLAttributes } from 'react';

type Props = { name: string; label: string; error?: string | undefined; hint?: string; optional?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'name'>;

/** One line of a form, with its hint or what is wrong with it. `optional`: the label says so itself. */
export function Field({ name, label, error, hint, optional, ...input }: Props) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}{!input.required && !optional && ' (optional)'}</label>
      <input id={name} name={name} {...input} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${name}-more` : undefined} />
      {(error || hint) && <p className={error ? 'error' : 'hint'} id={`${name}-more`}>{error ?? hint}</p>}
    </div>
  );
}

/** People do not see this field. Whoever fills it in is a program. */
export const Trap = () => <div className="trap" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>;
