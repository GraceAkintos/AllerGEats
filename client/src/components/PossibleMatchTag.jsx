// AI menu claims remain separate from restaurant verification.
export default function PossibleMatchTag({ dishes }) {
  return (
    <span
      className="possible-tag"
      title={`${dishes} menu item${dishes === 1 ? '' : 's'} explicitly support your selected preferences in AI menu analysis. Preparation and cross-contact are not established. Confirm with staff.`}
    >
      Menu options found · not verified
    </span>
  );
}
