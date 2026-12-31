import { WorkPlanet } from "@/features/worlds/client/work-planet";

/** A world was named by its work. Older links lead to the planet that the work inspired. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WorkPlanet bookId={id} />;
}
