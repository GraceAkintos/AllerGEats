// A restaurant with no verification whose menu has dishes that don't mention the selected allergies.
export default function PossibleMatchTag({ dishes }) {
  return (
    <span
      className="possible-tag"
      title={`${dishes} dishes on their menu don't mention your allergies. Menus leave out sauces, oils and shared equipment, so always confirm with staff.`}
    >
      Possible match from menu · not verified
    </span>
  );
}
