import { PublicResults } from "@/components/public-results";
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PublicResults token={token} />;
}
