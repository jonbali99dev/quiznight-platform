import { Host } from "@/components/host";
export default async function HostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Host id={id} />;
}
