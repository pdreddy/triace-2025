import { Icon } from '../components/Icons';
import { Link } from 'react-router-dom';

function NotFound() {
  return (
    <section className="page not-found">
      <Icon name="ball" size={56} />
      <h1>Out of <em>bounds.</em></h1>
      <p>That page isn’t on the court. Head back to the rules to get started.</p>
      <Link className="button" to="/triace">Back to rules <Icon name="arrow" size={18} /></Link>
    </section>
  );
}

export { NotFound };
