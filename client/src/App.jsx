import { useEffect, useState } from "react";
import Pages from "./pages";

function RestaurantsPage() {
  const [restaurants, setRestaurants] = useState([]);

  useEffect(() => {
    fetch("http://localhost:5001/api/restaurants")
      .then((response) => response.json())
      .then((data) => setRestaurants(data))
      .catch((error) => console.error("Error:", error));
  }, []);

  return (
    <div>
      <h1>AllerG Eats</h1>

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

function App() {
  return <Pages extraRoutes={{ "/restaurants": RestaurantsPage }} />;
}

export default App;










// import { useEffect, useState } from "react";

// function App() {
//   const [restaurants, setRestaurants] = useState([]);

//   useEffect(() => {
//     fetch("http://localhost:5001/api/restaurants")
//       .then((response) => response.json())
//       .then((data) => setRestaurants(data))
//       .catch((error) => console.error("Error:", error));
//   }, []);

//   return (
//     <div>
//       <h1>AllerG Eats</h1>

//       <h2>Restaurants</h2>

//       {restaurants.map((restaurant) => (
//         <div key={restaurant.id}>
//           <h3>{restaurant.name}</h3>
//           <p>
//             {restaurant.city}, {restaurant.state}
//           </p>
//         </div>
//       ))}
//     </div>
//   );
// }

// export default App;