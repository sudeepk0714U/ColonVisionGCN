# ColonXAI

[Run the Django and React application](WEB_APP.md) · [Local preview](http://127.0.0.1:8000/)

## Explainable Colon Disease Classification Using Vision Transformers and Graph Convolutional Networks

ColonXAI is a deep learning project for automated classification of colonoscopy images into six gastrointestinal disease and anatomical classes.

The project combines a **Vision Transformer (ViT)** for visual feature extraction with a **Graph Convolutional Network (GCN)** for graph-based classification. The extracted image representations are converted into a k-nearest-neighbor graph, allowing the GCN to learn relationships between visually similar colonoscopy images.

The web app uses the trained ViT-Small classifier and **multi-layer Grad-CAM** for individual images. The graph-based experiments below run in the research notebook.

---

## Project Overview

Colonoscopy images can contain visually similar patterns across different diseases and anatomical regions. Conventional image classification models treat each image independently, whereas graph-based learning can model relationships between samples.

The notebook explores a two-stage learning pipeline.

```text
                    Colonoscopy Image
                           │
                           ▼
                  Vision Transformer
                        (ViT)
                           │
                           ▼
                  Image Feature Vector
                           │
                           ▼
                  k-NN Graph Construction
                           │
                           ▼
                 Graph Convolutional
                    Network (GCN)
                           │
                           ▼
                 6-Class Classification
                           │
                           ▼
                     Prediction
```
