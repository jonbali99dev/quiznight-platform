import { halloweenIcons } from "@/lib/sample-icons";
export function TastingIconPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="avatar-picker tasting-icon-picker">
      <legend>Choose your character</legend>
      <div>
        {halloweenIcons.map((icon, i) => {
          const id = `halloween-${String(i + 1).padStart(2, "0")}`;
          return (
            <button
              key={id}
              type="button"
              aria-label={icon.replaceAll("-", " ")}
              aria-pressed={value === id}
              onClick={() => onChange(id)}
            >
              <img
                src={`/icons/halloween/${icon}.svg`}
                alt=""
                width={36}
                height={36}
              />
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
