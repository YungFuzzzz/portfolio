/* Editable project content. Keep IDs and aliases stable to preserve deep links.
   The homepage segment order remains in RING_IMAGES in js/main.js. */
(function () {
  "use strict";

  const byImage = {
    "assets/img/3xl.webp": {
      id: "project-01",
      aliases: ["project-06", "project-11"],
      title: "3XL",
      category: "Objects of Affection",
      year: "2024",
      description: "A study in scale and softness. An everyday object reimagined through proportion, material, and presence.",
      images: ["assets/img/3xl.webp", "assets/img/orsay.webp", "assets/img/monday.webp"],
      link: { label: "VISIT PROJECT", url: "https://example.com/3xl" }, // Replace with the real destination.
    },
    "assets/img/stapler.webp": {
      id: "project-02",
      aliases: ["project-07", "project-12"],
      title: "Stapler",
      category: "Objects of Affection",
      year: "2024",
      description: "A familiar desk tool, observed as a sculptural form. The project explores utility, rhythm, and quiet character.",
      images: ["assets/img/stapler.webp", "assets/img/3xl.webp"],
    },
    "assets/img/orsay.webp": {
      id: "project-03",
      aliases: ["project-08"],
      title: "d'Orsay",
      category: "Objects of Affection",
      year: "2024",
      description: "A silhouette-led exploration balancing elegance and restraint. Focused on line, negative space, and attitude.",
      images: ["assets/img/orsay.webp", "assets/img/monday.webp", "assets/img/stapler.webp"],
    },
    "assets/img/monday.webp": {
      id: "project-04",
      aliases: ["project-09"],
      title: "Monday",
      category: "Objects of Affection",
      year: "2024",
      description: "A visual note on beginnings. A simple composition that captures mood, texture, and the pace of a new week.",
      images: ["assets/img/monday.webp", "assets/img/10xl.webp"],
    },
    "assets/img/10xl.webp": {
      id: "project-05",
      aliases: ["project-10"],
      title: "10XL",
      category: "Objects of Affection",
      year: "2025",
      description: "An extension of the scale series. Pushing volume and familiarity into a bold, graphic object portrait.",
      images: ["assets/img/10xl.webp", "assets/img/3xl.webp"],
    },
  };

  function buildProjects(ringImages) {
    const occurrences = new Map();
    return ringImages.map((image, index) => {
      const meta = byImage[image] || {
        id: `project-${String(index + 1).padStart(2, "0")}`,
        title: `Project ${index + 1}`,
        category: "Project",
        year: "2026",
        description: "Project description coming soon.",
      };
      const occurrence = occurrences.get(image) || 0;
      occurrences.set(image, occurrence + 1);
      return {
        id: occurrence ? (meta.aliases?.[occurrence - 1] || meta.id) : meta.id,
        aliases: meta.aliases?.slice() || [],
        index,
        image,
        title: meta.title,
        category: meta.category,
        year: meta.year,
        description: meta.description,
        images: meta.images?.length ? meta.images.slice() : [image],
        link: meta.link?.url ? { label: meta.link.label || "VISIT PROJECT", url: meta.link.url } : null,
      };
    });
  }

  function findProjectById(projects, id) {
    return projects.find(project => project.id === id) ||
      projects.find(project => project.aliases.includes(id)) || null;
  }

  window.PortfolioContent = { byImage, buildProjects, findProjectById };
})();
