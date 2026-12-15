import Loading from '@/app/loading';

/** Preview of the dots shown between tapping a link and the next page being ready. */
export default function WaitPreview() {
  return <main className="screen page"><Loading /></main>;
}
