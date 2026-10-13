import { Controller } from "@/components/controller";
export default async function ControllerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Controller id={id} />;
}
