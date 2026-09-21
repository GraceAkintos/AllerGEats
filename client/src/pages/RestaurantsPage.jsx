import { useEffect, useState } from "react";
import Link from "../router/Link.jsx";

export default function RestaurantsPage() {
  const [restaurants, setRestaurants] = useState([]);

  useEffect(() => {
    fetch("http://localhost:5001/api/restaurants")
      .then((response) => response.json())
      .then((data) => setRestaurants(data))
      .catch((error) => console.error("Error:", error));
  }, []);

  return (
    <div className="restaurants">
      <h1>AllerG Eats</h1>
      <Link className="link" to="/account/preferences">Edit preferences</Link>

      <h2>Restaurants</h2>

      {restaurants.map((restaurant) => (
        <div key={restaurant.id}>
          <h3>{restaurant.name}</h3>
          <p>
            {restaurant.city}, {restaurant.state}
          </p>
        </div>
      ))}
    </div>
  );
}

