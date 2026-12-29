#include <cstdio>
#include <cmath>
#include <algorithm>
#include <io.h>
#include <fcntl.h>
constexpr int W=1280,H=720;
struct C{
 float r,g,b;
 C operator*(float s)const{return{r*s,g*s,b*s};}
 C operator+(C a)const{return{r+a.r,g+a.g,b+a.b};}
};
C mix(C a,C b,float v){v=std::clamp(v,0.f,1.f);return a*(1-v)+b*v;}
const C peach{255,137,90},dark{16,10,47},pink{255,25,130},cyan{28,185,249};
unsigned char buf[H*W*3];
C pixels[H][W];
float hill(float x,float z){
 float v=std::max(0.f,fabsf(x)-3.4f+.48f*sinf(.32f*z));
 float h=.85f+.27f*sinf(1.1f*x+.57f*z)+.24f*cosf(.85f*z-.69f*x)+.18f*sinf(1.9f*x+1.43f*z)+.1f*cosf(x*3-z*2);
 return std::min(v*.78f,6.5f)*h;
}
void scene(float t){
 const float road=t*6, offset=1.3f*sinf(t*.8f), horizon=319+13*cosf(t*.9f);
 const float sx=640-48*offset,sy=horizon-90;
 for(int y=0;y<H;y++){
  float v=(y-sy)/155;
  C sky=mix(dark,{136,42,136},y/290.f);sky=mix(sky,peach,(y-horizon+106)/119);
  for(int x=0;x<W;x++){
   float u=(x-sx)/155,r=u*u+v*v;
   C c=sky+C{85,36,4}*(1.f/(.8f+r));
   if(r<1 && (v<-.13f||fmodf(y+120-t*9,19)>2+10*v))c=mix({255,244,137},{255,30,85},.5f+.55f*v);
   if(y<horizon-55&&r>1.08f){
    unsigned int k=(x+y*W)*2654435761u;k^=k>>16;k*=0x85ebca6bu;
    if(k%1703==0)c=c+C{145,146,156}*(.46f+.42f*sinf(k%200+t*2));
   }
   if(y>horizon){
    float z=885/(y-horizon),a=(x-640)*z/585+offset;
    float du=fabsf(a-roundf(a)),dv=fabsf(road+z-roundf(road+z));
    float dist=std::min(du*585/z,dv*885/(z*z));
    c=mix({7,6,28},{43,8,71},z/17.f);
    float refl=1/(1+a*a*2);
    c=c+pink*(.23f*refl+.09f/(.18f+dist*dist));
    c=c+mix({210,32,181},cyan,(y-horizon)/405)*(std::min(1.f,9/z)*std::max(0.f,1.2f-dist));
    c=mix(c,peach,(z-12)/58);
   }
   pixels[y][x]=c;
  }
 }
 // Height field projected back to front, with depth fog and luminous ridgelines.
 for(int layer=620;layer>0;--layer){
  float z=1.35f+layer*.075f-fmodf(road,.075f),world=road+z,f=585/z, fog=std::min(.94f,z/51);
  for(int i=-44;i<44;i++){
   float a=i*.5f,b=a+.5f,ha=hill(a,world),hb=hill(b,world);
   if(ha+hb<=0)continue;
   int left=std::max(0,int(ceilf(640+(a-offset)*f))),right=std::min(W,int(ceilf(640+(b-offset)*f)));
   if(right<=left)continue;
   float shift=.075f/z, prevA=hill(a-(a-offset)*shift,world-.075f),prevB=hill(b-(b-offset)*shift,world-.075f);
   float light=.5f+.4f*sinf(3*(ha-hb)+6*(ha-prevA));
   C face=mix({14,7,39},{65,13,88},light),edge=mix(cyan,pink,.5f+.5f*sinf(i*.14f+world*.22f));
   for(int x=left;x<right;x++){
    float u=((x-640)/f+offset-a)*2,h=ha+(hb-ha)*u;
    float py=horizon+(1.515f-h)*f, dz=prevA+(prevB-prevA)*u;
    int py2=int(horizon+(1.515f-dz)*585/(z-.075f));
    float dl=std::min(u,1-u)*f*.5f,dw=fabsf(world-roundf(world))*f;
    C c=mix(face,edge,.76f*std::max(0.f,1-std::min(dl,dw)*.82f));
    c=mix(c,{242,84,116},fog);
    for(int y=std::max(0,std::min(int(py),py2)-1);y<=std::min(H-1,std::max(py2,int(py))+1);y++)pixels[y][x]=c;
   }
  }
 }
 unsigned char* out=buf;
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){
   auto c=pixels[y][x];float u=(x-640)/640.f,v=(y-360)/360.f;c=c*(1-.17f*(u*u+v*v));
   for(float k:{c.r,c.g,c.b}) *out++=(unsigned char)std::clamp(k,0.f,255.f);
 }
}
int main(int argc,char**argv){
 _setmode(_fileno(stdout),_O_BINARY);
 int n=argc>1?atoi(argv[1]):180;
 for(int i=0;i<n;i++){scene(i/30.f);if(fwrite(buf,1,sizeof buf,stdout)!=sizeof buf)return 2;}
}

