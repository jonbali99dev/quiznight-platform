import { Display } from "@/components/display";
export default async function DisplayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Display id={id} />;
}
