import "../sites.css";

export default function LoadingSites() {
  return <div className="site-list-loading" role="status">
    <h1>Loading your sites</h1>
    <div aria-hidden="true"><span /><span /><span /></div>
  </div>;
}
