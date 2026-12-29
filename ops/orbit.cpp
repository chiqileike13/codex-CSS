#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <cstdint>
#include <chrono>
#include <algorithm>
#include <io.h>
#include <fcntl.h>
// Deterministic 3D light trails. Stream 1280x720 RGB24 frames to FFmpeg.
constexpr int W=1280,H=720,N=W*H;
constexpr float PI=3.14159265f;
struct V{
 float x,y,z;
 V operator*(float a)const{return{x*a,y*a,z*a};}
 V operator+(V b)const{return{x+b.x,y+b.y,z+b.z};}
 void turn(float &a,float &b,float t){float c=cosf(t),s=sinf(t),q=c*a-s*b;b=s*a+c*b;a=q;}
};
V pic[N],glow[N/16],tmp[N/16]; unsigned char rgb[3*N];
uint32_t seed=71;
float rnd(){seed=1664525u*seed+1013904223u;return(seed>>8)*(1.f/16777216);}
void light(float x,float y,V c){
 int i=int(x),j=int(y);
 if(i<1||j<1||i>=W-2||j>=H-2)return;
 float f=x-i,g=y-j; V*p=pic+j*W+i;
 p[0]=p[0]+c*((1-f)*(1-g));p[1]=p[1]+c*(f*(1-g));
 p[W]=p[W]+c*((1-f)*g);p[W+1]=p[W+1]+c*(f*g);
}
void blur(int radius){
 const int w=W/4,h=H/4;
 for(int j=0;j<h;j++){V t={};for(int i=-radius;i<w;i++){
 if(i+radius<w)t=t+glow[j*w+i+radius];
 if(i>radius)t=t+glow[j*w+i-radius-1]*-1;
 if(i>=0)tmp[j*w+i]=t*(1.f/(2*radius+1));}}
 for(int i=0;i<w;i++){V t={};for(int j=-radius;j<h;j++){
 if(j+radius<h)t=t+tmp[(j+radius)*w+i];
 if(j>radius)t=t+tmp[(j-radius-1)*w+i]*-1;
 if(j>=0)glow[j*w+i]=t*(1.f/(2*radius+1));}}
}
unsigned char tone(float x){x=std::max(0.f,x);return (unsigned char)(255*sqrtf(x/(1+x)));}
void frame(float t){
 seed=71; std::fill_n(pic,N,V{});std::fill_n(glow,N/16,V{});
 for(int i=0;i<3600;i++){
  float x=rnd()*W,y=rnd()*H,s=rnd(),v=.01f+.27f*powf(s,9)*(.6f+.4f*sinf(i+3*t));
  light(fmodf(x+22*s*t,W),y,{v*.5f,v*.72f,v});
 }
 float a=t*PI/4, pitch=.57f+.46f*sinf(a-.8f),cam=5.5f+.76f*cosf(a);
 for(int i=0;i<260000;i++){
  int band=i%6;
  float u=rnd()*2*PI,h=rnd(),q=rnd(),z=rnd(),b=band*PI/3;
  float ang=u+a*(1+(band%2)),k=ang*3+b+a;
  float scatter=powf(z,6),width=.012f+.23f*h*h+scatter*.6f;
  float radius=1.46f+.34f*cosf(k)+width*cosf(6*PI*q)+.065f*sinf(5*u+9*h+a);
  V p={radius*cosf(ang),.44f*sinf(k)+width*sinf(q*6*PI),radius*sinf(ang)};
  p.turn(p.x,p.y,.35f*sinf(b+2*a));p.turn(p.y,p.z,pitch);p.turn(p.x,p.y,-.32f+.36f*cosf(a));
  float depth=cam-p.z, f=975/depth, x=W*.5f+f*p.x,y=H*.5f+f*p.y;
  float spark=powf(rnd(),68),v=(.09f+.78f*powf(.5f+.5f*cosf(u*4+2*b-a*4),4)+spark*4)*(.22f+1.8f/depth)*(1.08f-scatter);
  V c=band%3==0?V{1.9f,.52f,.093f}:band%3==1?V{.035f,.64f,1.5f}:V{.11f,1.25f,1.05f};
  c=c*v;light(x,y,c);
  if(spark>.79f){for(int m=1;m<11;m++){V s=c*(.22f/(m*m));light(x+m,y,s);light(x-m,y,s);light(x,y+m,s);light(x,y-m,s);}}
 }
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){int i=y*W+x,j=y/4*(W/4)+x/4;glow[j]=glow[j]+pic[i]*.0625f;}
 blur(2);blur(4);blur(6);
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){
  int i=y*W+x;float a=(x-640)/720.f,b=(y-360)/480.f,bg=.12f+.88f*std::max(0.f,1-a*a-b*b);
  V p=pic[i]+glow[y/4*(W/4)+x/4]*.62f+V{.0008f,.0032f,.009f}*bg;
  rgb[3*i]=tone(p.x);rgb[3*i+1]=tone(p.y);rgb[3*i+2]=tone(p.z);
 }
}
int main(int argc,char**argv){
 _setmode(_fileno(stdout),_O_BINARY);
 int n=argc>1?atoi(argv[1]):240;
 auto start=std::chrono::steady_clock::now();
 for(int i=0;i<n;i++){frame(i/30.f);if(fwrite(rgb,1,sizeof rgb,stdout)!=sizeof rgb)return 2;}
 double elapsed=std::chrono::duration<double>(std::chrono::steady_clock::now()-start).count();
 fprintf(stderr,"%d frames, %.2f s incl. pipe, %.2f fps\n",n,elapsed,n/elapsed);
}
