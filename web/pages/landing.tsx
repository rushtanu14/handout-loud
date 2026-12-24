import { KeptList } from "@/components/kept";
import { Lamp } from "@/components/lamp/lamp";

export function Landing() {
  return (
    <>
      <title>Handout Loud: hear your Word worksheet before a student does</title>
      <Lamp>
        <KeptList />
      </Lamp>
    </>
  );
}
